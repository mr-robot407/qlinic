import type { Clinic, Lead, Session, Token } from '../domain/types.js';
import { errors, type AdvanceInput, type ClinicSettings, type IssueTokenInput, type Repo, type TokenPatch, type UndoInput } from './types.js';

const key = (clinicId: string, date: string) => `${clinicId}#${date}`;

/** In-memory repository for tests and local development. Mirrors the DynamoDB semantics. */
export class MemoryRepo implements Repo {
  private clinics = new Map<string, Clinic>();
  private sessions = new Map<string, Session>();
  private tokens = new Map<string, Map<number, Token>>();
  private phones = new Map<string, Map<string, number>>();
  private connections = new Map<string, string>(); // connectionId -> channel
  readonly leads: Lead[] = [];

  async getClinic(id: string) {
    return this.clinics.get(id) ?? null;
  }
  async getClinicBySlug(slug: string) {
    for (const c of this.clinics.values()) if (c.slug === slug) return c;
    return null;
  }
  async saveLead(lead: Lead) {
    this.leads.push({ ...lead });
  }
  async listClinics() {
    return [...this.clinics.values()];
  }
  async putClinic(clinic: Clinic) {
    this.clinics.set(clinic.id, { ...clinic });
  }
  async updateClinicSettings(id: string, patch: ClinicSettings) {
    const c = this.clinics.get(id);
    if (!c) throw errors.notFound('Clinic');
    const next = { ...c, ...patch };
    this.clinics.set(id, next);
    return next;
  }

  async ensureSession(clinicId: string, date: string, now: number) {
    const k = key(clinicId, date);
    let s = this.sessions.get(k);
    if (!s) {
      s = { clinicId, date, lastNo: 0, servingNo: null, servingSince: null, onlineUsed: 0, seen: 0, paused: false, updatedAt: now };
      this.sessions.set(k, s);
    }
    return { ...s };
  }
  async listTokens(clinicId: string, date: string) {
    return [...(this.tokens.get(key(clinicId, date))?.values() ?? [])].map((t) => ({ ...t }));
  }
  async findTokenByPhone(clinicId: string, date: string, phone: string) {
    const no = this.phones.get(key(clinicId, date))?.get(phone);
    if (no === undefined) return null;
    const t = this.tokens.get(key(clinicId, date))?.get(no);
    return t ? { ...t } : null;
  }

  async issueToken(input: IssueTokenInput) {
    const k = key(input.clinicId, input.date);
    const s = await this.sessionRef(input.clinicId, input.date, input.now);
    const phones = this.phones.get(k) ?? new Map<string, number>();
    if (input.phone && phones.has(input.phone)) throw errors.duplicatePhone(phones.get(input.phone)!);
    if (input.src === 'online' && s.onlineUsed >= input.onlineCap) throw errors.onlineFull();

    s.lastNo += 1;
    if (input.src === 'online') s.onlineUsed += 1;
    s.updatedAt = input.now;
    const token: Token = {
      clinicId: input.clinicId,
      date: input.date,
      no: s.lastNo,
      name: input.name,
      src: input.src,
      status: 'waiting',
      createdAt: input.now,
      ...(input.phone ? { phone: input.phone } : {}),
    };
    const list = this.tokens.get(k) ?? new Map<number, Token>();
    list.set(token.no, token);
    this.tokens.set(k, list);
    if (input.phone) {
      phones.set(input.phone, token.no);
      this.phones.set(k, phones);
    }
    return { ...token };
  }

  async advance(input: AdvanceInput) {
    const k = key(input.clinicId, input.date);
    const s = await this.sessionRef(input.clinicId, input.date, input.now);
    if (s.servingNo !== input.fromNo) throw errors.conflict();
    const list = this.tokens.get(k) ?? new Map<number, Token>();
    if (input.fromNo !== null) {
      const cur = list.get(input.fromNo);
      if (!cur || cur.status !== 'serving') throw errors.conflict();
      cur.status = input.outcome;
      cur.finishedAt = input.now;
      if (input.outcome === 'done') s.seen += 1;
    }
    if (input.toNo !== null) {
      const nxt = list.get(input.toNo);
      if (!nxt || nxt.status !== 'waiting') throw errors.conflict();
      nxt.status = 'serving';
      nxt.calledAt = input.now;
    }
    s.servingNo = input.toNo;
    s.servingSince = input.toNo !== null ? input.now : null;
    s.updatedAt = input.now;
  }

  async undoAdvance(input: UndoInput) {
    const s = await this.sessionRef(input.clinicId, input.date, input.now);
    if (s.servingNo !== input.servingNo) throw errors.conflict();
    const list = this.tokens.get(key(input.clinicId, input.date)) ?? new Map<number, Token>();
    const cur = input.servingNo !== null ? list.get(input.servingNo) : undefined;
    const back = input.backNo !== null ? list.get(input.backNo) : undefined;
    if ((input.servingNo !== null && cur?.status !== 'serving') || (input.backNo !== null && (!back || !['done', 'noshow'].includes(back.status)))) throw errors.conflict();
    if (cur) {
      cur.status = 'waiting';
      delete cur.calledAt;
      cur.alertedTurn = false;
    }
    if (back) {
      back.status = 'serving';
      delete back.finishedAt;
      if (input.backWasDone) s.seen -= 1;
    }
    s.servingNo = input.backNo;
    s.servingSince = input.backNo !== null ? input.backCalledAt : null;
    s.updatedAt = input.now;
  }

  async setPaused(clinicId: string, date: string, paused: boolean, now: number) {
    const s = await this.sessionRef(clinicId, date, now);
    s.paused = paused;
    s.updatedAt = now;
  }

  async updateToken(clinicId: string, date: string, no: number, patch: TokenPatch) {
    const t = this.tokens.get(key(clinicId, date))?.get(no);
    if (!t) throw errors.notFound('Token');
    for (const [k, v] of Object.entries(patch)) {
      if (v === null) delete (t as unknown as Record<string, unknown>)[k];
      else if (v !== undefined) (t as unknown as Record<string, unknown>)[k] = v;
    }
    const s = this.sessions.get(key(clinicId, date));
    if (s && patch.status) s.updatedAt = Date.now();
  }

  async releasePhone(clinicId: string, date: string, phone: string) {
    this.phones.get(key(clinicId, date))?.delete(phone);
  }

  async addConnection(channel: string, connectionId: string) {
    this.connections.set(connectionId, channel);
  }
  async removeConnection(connectionId: string) {
    this.connections.delete(connectionId);
  }
  async listConnections(channel: string) {
    return [...this.connections.entries()].filter(([, c]) => c === channel).map(([id]) => id);
  }

  private async sessionRef(clinicId: string, date: string, now: number): Promise<Session> {
    await this.ensureSession(clinicId, date, now);
    return this.sessions.get(key(clinicId, date))!;
  }
}
