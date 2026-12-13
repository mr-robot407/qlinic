import {
  aheadOf,
  expectedCallTime,
  nextToCall,
  pendingAlerts,
  servingToken,
  toPublicSnapshot,
} from './domain/queue.js';
import { localDate } from './domain/time.js';
import type { Clinic, Lead, PublicSnapshot, PushSubscriptionJSON, Token } from './domain/types.js';
import type { Notifier } from './notify.js';
import { channelFor, errors, type ClinicSettings, type Repo } from './repo/types.js';

export interface PublicClinicView {
  slug: string;
  doctorName: string;
  specialty: string;
  area: string;
  room: string;
  sessionLabel: string;
  bookingOpensAt: string;
  bookingClosesAt: string;
  alertAhead: number;
  onlineCap: number;
  address?: string;
  phone?: string;
}

export interface PatientTokenView {
  no: number;
  name: string;
  status: Token['status'];
  createdAt: number;
  calledAt?: number;
  alertsOn: boolean;
  ahead: number | null;
  expectedAt: number | null;
}

export interface StaffTokenView {
  no: number;
  name: string;
  src: Token['src'];
  status: Token['status'];
  phoneLast4?: string;
  createdAt: number;
  calledAt?: number;
  finishedAt?: number;
  expectedAt?: number;
}

export function publicClinic(c: Clinic): PublicClinicView {
  return {
    slug: c.slug,
    doctorName: c.doctorName,
    specialty: c.specialty,
    area: c.area,
    room: c.room,
    sessionLabel: c.sessionLabel,
    bookingOpensAt: c.bookingOpensAt,
    bookingClosesAt: c.bookingClosesAt,
    alertAhead: c.alertAhead,
    onlineCap: c.onlineCap,
    ...(c.address ? { address: c.address } : {}),
    ...(c.phone ? { phone: c.phone } : {}),
  };
}

function text(raw: unknown, field: string, label: string, min: number, max: number): string {
  const v = typeof raw === 'string' ? raw.replace(/\s+/g, ' ').trim() : '';
  if (v.length < min) throw errors.badRequest(`Enter ${label}`, field);
  if (v.length > max) throw errors.badRequest(`Keep ${label} under ${max} characters`, field);
  return v;
}

/** Accepts 98765 43210, 098765 43210 or +91 98765 43210; returns +919876543210. */
export function indianMobile(raw: unknown): string {
  const d = typeof raw === 'string' ? raw.replace(/[\s-]/g, '').replace(/^(\+91|0)/, '') : '';
  if (!/^[6-9]\d{9}$/.test(d)) throw errors.badRequest('Enter a 10-digit mobile number', 'phone');
  return `+91${d}`;
}

function cleanName(raw: unknown): string {
  if (typeof raw !== 'string') throw errors.badRequest('Enter the patient’s name');
  const name = raw.replace(/\s+/g, ' ').trim();
  if (name.length < 2) throw errors.badRequest('Enter the patient’s name');
  if (name.length > 60) throw errors.badRequest('Keep the name under 60 characters');
  return name;
}

export class QueueService {
  constructor(
    private readonly repo: Repo,
    private readonly notifier: Notifier,
    private readonly now: () => number = Date.now,
    private readonly appUrl: string = 'https://qlinik.in',
  ) {}

  private async clinicBySlug(slug: string): Promise<Clinic> {
    const c = await this.repo.getClinicBySlug(slug);
    if (!c) throw errors.notFound('Clinic');
    return c;
  }
  private async clinicById(id: string): Promise<Clinic> {
    const c = await this.repo.getClinic(id);
    if (!c) throw errors.notFound('Clinic');
    return c;
  }
  private today(c: Clinic): string {
    return localDate(this.now(), c.timezone);
  }

  private async state(c: Clinic) {
    const date = this.today(c);
    const [session, tokens] = await Promise.all([
      this.repo.ensureSession(c.id, date, this.now()),
      this.repo.listTokens(c.id, date),
    ]);
    const snapshot = toPublicSnapshot(c, session, tokens, this.now());
    return { date, session, tokens, snapshot };
  }

  // ---------- Patients ----------

  async getPublicClinic(slug: string): Promise<{ clinic: PublicClinicView; snapshot: PublicSnapshot }> {
    const c = await this.clinicBySlug(slug);
    const { snapshot } = await this.state(c);
    return { clinic: publicClinic(c), snapshot };
  }

  /** "Set up my clinic" form. A filled honeypot field means a bot: answer ok, store nothing. */
  async submitLead(b: Record<string, unknown>): Promise<{ ok: true }> {
    const lead: Lead = {
      id: crypto.randomUUID(),
      name: text(b.name, 'name', 'your name', 2, 80),
      clinic: text(b.clinic, 'clinic', 'the clinic or doctor’s name', 2, 120),
      phone: indianMobile(b.phone),
      createdAt: this.now(),
    };
    const area = text(b.area, 'area', 'the area', 0, 80);
    const message = text(b.message, 'message', 'the message', 0, 1000);
    if (area) lead.area = area;
    if (message) lead.message = message;
    if (typeof b.website === 'string' && b.website) return { ok: true };
    await this.repo.saveLead(lead);
    // The lead is already safe in the table; a failed notification must not lose it or
    // show the clinic an error for something that worked.
    try {
      await this.notifier.alertOps?.(
        `Qlinik: ${lead.clinic} asked for a call`,
        [
          `Name:   ${lead.name}`,
          `Clinic: ${lead.clinic}`,
          `Phone:  ${lead.phone}`,
          lead.area ? `Area:   ${lead.area}` : null,
          lead.message ? `\nNotes:\n${lead.message}` : null,
          `\nReceived ${new Date(lead.createdAt).toISOString()}`,
        ]
          .filter(Boolean)
          .join('\n'),
      );
    } catch (e) {
      console.error('Could not send the lead notification', e);
    }
    return { ok: true };
  }

  /** Public directory: every clinic with today's live queue, sorted by doctor name. */
  async listClinics(): Promise<{ clinic: PublicClinicView; snapshot: PublicSnapshot }[]> {
    const clinics = await this.repo.listClinics();
    const rows = await Promise.all(clinics.map(async (c) => ({ clinic: publicClinic(c), snapshot: (await this.state(c)).snapshot })));
    return rows.sort((a, b) => a.clinic.doctorName.localeCompare(b.clinic.doctorName));
  }

  async channelForSlug(slug: string): Promise<string> {
    const c = await this.clinicBySlug(slug);
    return channelFor(c.id, this.today(c));
  }

  private patientView(t: Token, snapshot: PublicSnapshot): PatientTokenView {
    const waiting = t.status === 'waiting';
    return {
      no: t.no,
      name: t.name,
      status: t.status,
      createdAt: t.createdAt,
      calledAt: t.calledAt,
      alertsOn: Boolean(t.push),
      ahead: waiting ? aheadOf(snapshot, t.no) : null,
      expectedAt: waiting ? expectedCallTime(snapshot, t.no, this.now()) : null,
    };
  }

  async book(slug: string, phone: string, rawName: unknown) {
    const c = await this.clinicBySlug(slug);
    const name = cleanName(rawName);
    const { date, snapshot } = await this.state(c);
    if (!snapshot.bookingOpen) throw errors.bookingClosed();
    await this.repo.issueToken({ clinicId: c.id, date, name, src: 'online', phone, onlineCap: c.onlineCap, now: this.now() });
    const after = await this.afterChange(c);
    // An empty room calls the first patient automatically only from the console; never here.
    const mine = after.tokens.find((t) => t.phone === phone && t.status !== 'cancelled');
    return { clinic: publicClinic(c), snapshot: after.snapshot, token: mine ? this.patientView(mine, after.snapshot) : null };
  }

  async myToken(slug: string, phone: string) {
    const c = await this.clinicBySlug(slug);
    const { date, snapshot } = await this.state(c);
    const t = await this.repo.findTokenByPhone(c.id, date, phone);
    return { clinic: publicClinic(c), snapshot, token: t ? this.patientView(t, snapshot) : null };
  }

  async cancelMine(slug: string, phone: string) {
    const c = await this.clinicBySlug(slug);
    const date = this.today(c);
    const t = await this.repo.findTokenByPhone(c.id, date, phone);
    if (!t) throw errors.notFound('Token');
    if (t.status !== 'waiting') throw errors.badRequest('Only a waiting token can be cancelled');
    await this.repo.updateToken(c.id, date, t.no, { status: 'cancelled' });
    await this.repo.releasePhone(c.id, date, phone);
    const after = await this.afterChange(c);
    return { snapshot: after.snapshot };
  }

  async savePush(slug: string, phone: string, sub: unknown) {
    const s = sub as PushSubscriptionJSON | undefined;
    if (!s || typeof s.endpoint !== 'string' || !s.endpoint.startsWith('https://') || !s.keys?.p256dh || !s.keys?.auth) {
      throw errors.badRequest('Invalid push subscription');
    }
    const c = await this.clinicBySlug(slug);
    const date = this.today(c);
    const t = await this.repo.findTokenByPhone(c.id, date, phone);
    if (!t) throw errors.notFound('Token');
    await this.repo.updateToken(c.id, date, t.no, {
      push: { endpoint: s.endpoint, keys: { p256dh: s.keys.p256dh, auth: s.keys.auth } },
    });
    // If the patient is already close, alert right away.
    await this.afterChange(c, { broadcast: false });
    return { ok: true };
  }

  /** Turn alerts off: forget this browser's subscription. */
  async clearPush(slug: string, phone: string) {
    const c = await this.clinicBySlug(slug);
    const date = this.today(c);
    const t = await this.repo.findTokenByPhone(c.id, date, phone);
    if (!t) throw errors.notFound('Token');
    await this.repo.updateToken(c.id, date, t.no, { push: null });
    return { ok: true };
  }

  // ---------- Staff ----------

  async staffQueue(clinicId: string) {
    const c = await this.clinicById(clinicId);
    const { session, tokens, snapshot } = await this.state(c);
    return { clinic: { id: c.id, ...publicClinic(c), avgMinutes: c.avgMinutes }, session, snapshot, tokens: this.staffTokens(tokens, snapshot) };
  }

  private staffTokens(tokens: Token[], snapshot: PublicSnapshot): StaffTokenView[] {
    const now = this.now();
    return [...tokens]
      .sort((a, b) => a.no - b.no)
      .map((t) => ({
        no: t.no,
        name: t.name,
        src: t.src,
        status: t.status,
        phoneLast4: t.phone?.slice(-4),
        createdAt: t.createdAt,
        calledAt: t.calledAt,
        finishedAt: t.finishedAt,
        expectedAt: t.status === 'waiting' ? expectedCallTime(snapshot, t.no, now) : undefined,
      }));
  }

  async callNext(clinicId: string) {
    return this.advance(clinicId, 'done');
  }
  async noShow(clinicId: string) {
    return this.advance(clinicId, 'noshow');
  }

  private async advance(clinicId: string, outcome: 'done' | 'noshow') {
    const c = await this.clinicById(clinicId);
    const { date, session, tokens } = await this.state(c);
    if (session.paused) throw errors.paused();
    const current = servingToken(tokens);
    if (outcome === 'noshow' && !current) throw errors.badRequest('Nobody is with the doctor right now');
    const next = nextToCall(tokens);
    if (!current && !next) throw errors.badRequest('Nobody is waiting');
    await this.repo.advance({
      clinicId: c.id,
      date,
      fromNo: current?.no ?? null,
      toNo: next?.no ?? null,
      outcome,
      now: this.now(),
    });
    await this.afterChange(c);
    return this.staffQueue(clinicId);
  }

  /**
   * Reverses the last "Call next" or "No-show": the patient just called goes back to
   * waiting and the one just finished goes back in with the doctor.
   */
  async undo(clinicId: string) {
    const c = await this.clinicById(clinicId);
    const { date, tokens } = await this.state(c);
    const current = servingToken(tokens);
    const finished = tokens.filter((t) => (t.status === 'done' || t.status === 'noshow') && t.finishedAt);
    const last = finished.sort((a, b) => (b.finishedAt ?? 0) - (a.finishedAt ?? 0))[0];
    // The finished patient belongs to this action only if they left when the current one came in.
    const back = last && (!current || last.finishedAt === current.calledAt) ? last : undefined;
    if (!current && !back) throw errors.badRequest('Nothing to undo');
    await this.repo.undoAdvance({
      clinicId: c.id,
      date,
      servingNo: current?.no ?? null,
      backNo: back?.no ?? null,
      backWasDone: back?.status === 'done',
      backCalledAt: back?.calledAt ?? null,
      now: this.now(),
    });
    await this.afterChange(c);
    return this.staffQueue(clinicId);
  }

  /** A patient marked no-show has arrived: back to waiting. Lowest number is called first, so they are next. */
  async requeue(clinicId: string, rawNo: unknown) {
    const c = await this.clinicById(clinicId);
    const date = this.today(c);
    const t = (await this.repo.listTokens(c.id, date)).find((x) => x.no === Number(rawNo));
    if (!t) throw errors.notFound('Token');
    if (t.status !== 'noshow') throw errors.badRequest('Only a no-show can be put back in the queue');
    await this.repo.updateToken(c.id, date, t.no, { status: 'waiting', calledAt: null, finishedAt: null, alertedNear: false, alertedTurn: false });
    await this.afterChange(c);
    return this.staffQueue(clinicId);
  }

  async setPaused(clinicId: string, paused: unknown) {
    if (typeof paused !== 'boolean') throw errors.badRequest('paused must be true or false');
    const c = await this.clinicById(clinicId);
    await this.repo.setPaused(c.id, this.today(c), paused, this.now());
    await this.afterChange(c);
    return this.staffQueue(clinicId);
  }

  async addWalkin(clinicId: string, rawName: unknown) {
    const c = await this.clinicById(clinicId);
    const name = cleanName(rawName);
    const token = await this.repo.issueToken({
      clinicId: c.id,
      date: this.today(c),
      name,
      src: 'walkin',
      onlineCap: c.onlineCap,
      now: this.now(),
    });
    await this.afterChange(c);
    return { issued: { no: token.no, name: token.name }, ...(await this.staffQueue(clinicId)) };
  }

  async updateSettings(clinicId: string, body: Record<string, unknown>) {
    const patch: ClinicSettings = {};
    if (body.room !== undefined) patch.room = text(body.room, 'room', 'the room', 1, 40);
    if (body.sessionLabel !== undefined) patch.sessionLabel = text(body.sessionLabel, 'sessionLabel', 'the session name', 2, 60);
    if (body.address !== undefined) patch.address = text(body.address, 'address', 'the address', 0, 160);
    if (body.phone !== undefined) {
      patch.phone = text(body.phone, 'phone', 'the clinic phone', 0, 20);
      if (patch.phone && !/^\+?[\d\s-]{6,}$/.test(patch.phone)) throw errors.badRequest('Enter a valid phone number', 'phone');
    }
    for (const k of ['bookingOpensAt', 'bookingClosesAt'] as const) {
      if (body[k] === undefined) continue;
      if (typeof body[k] !== 'string' || !/^([01]\d|2[0-3]):[0-5]\d$/.test(body[k])) throw errors.badRequest('Enter a time like 16:00', k);
      patch[k] = body[k];
    }
    if (patch.bookingOpensAt || patch.bookingClosesAt) {
      const c = await this.clinicById(clinicId);
      if ((patch.bookingOpensAt ?? c.bookingOpensAt) >= (patch.bookingClosesAt ?? c.bookingClosesAt)) {
        throw errors.badRequest('Booking must open before it closes', 'bookingClosesAt');
      }
    }
    if (body.avgMinutes !== undefined) {
      const v = Number(body.avgMinutes);
      if (!Number.isFinite(v) || v < 1 || v > 60) throw errors.badRequest('Average time must be 1–60 minutes');
      patch.avgMinutes = v;
    }
    if (body.onlineCap !== undefined) {
      const v = Number(body.onlineCap);
      if (!Number.isInteger(v) || v < 0 || v > 500) throw errors.badRequest('Online tokens must be 0–500');
      patch.onlineCap = v;
    }
    const c = await this.repo.updateClinicSettings(clinicId, patch);
    await this.afterChange(c);
    return this.staffQueue(clinicId);
  }

  // ---------- Side effects after any queue change ----------

  private async afterChange(c: Clinic, opts: { broadcast?: boolean } = {}) {
    const state = await this.state(c);
    if (opts.broadcast !== false) {
      await this.notifier.broadcast(channelFor(c.id, state.date), { type: 'queue', snapshot: state.snapshot });
    }
    const alerts = pendingAlerts(c, state.snapshot, state.tokens);
    await Promise.all(
      alerts.map(async ({ token, kind, ahead }) => {
        const url = `${this.appUrl}/c/${c.slug}`;
        const payload =
          kind === 'turn'
            ? { title: 'It’s your turn', body: `Token ${token.no} · please go to ${c.room} now.`, url, tag: `turn-${token.no}` }
            : {
                title: 'Leave now for your visit',
                body: `${ahead} ${ahead === 1 ? 'patient' : 'patients'} ahead of token ${token.no}. Expected around ${this.clock(
                  expectedCallTime(state.snapshot, token.no, this.now()),
                  c.timezone,
                )}.`,
                url,
                tag: `near-${token.no}`,
              };
        await this.notifier.push(token.push!, payload);
        await this.repo.updateToken(c.id, state.date, token.no, kind === 'turn' ? { alertedTurn: true } : { alertedNear: true });
      }),
    );
    return state;
  }

  private clock(ms: number, timezone: string) {
    return new Intl.DateTimeFormat('en-IN', { timeZone: timezone, hour: 'numeric', minute: '2-digit' }).format(new Date(ms));
  }
}
