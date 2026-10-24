import {
  aheadOf,
  expectedCallTime,
  nextToCall,
  pendingAlerts,
  servingToken,
  toPublicSnapshot,
} from './domain/queue.js';
import { localDate } from './domain/time.js';
import type { Clinic, PublicSnapshot, PushSubscriptionJSON, Token } from './domain/types.js';
import type { Notifier } from './notify.js';
import { channelFor, errors, type Repo } from './repo/types.js';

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
  };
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
    private readonly appUrl: string = 'https://qlinic.in',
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
    const patch: { avgMinutes?: number; onlineCap?: number } = {};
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
