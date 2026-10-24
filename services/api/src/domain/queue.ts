import type { Clinic, PublicSnapshot, Session, Token } from './types.js';
import { isWithinWindow } from './time.js';

const MINUTE = 60_000;
const ROLLING_SAMPLES = 8;
const MIN_SAMPLES = 3;

export function byNo(a: Token, b: Token): number {
  return a.no - b.no;
}

export function waitingTokens(tokens: Token[]): Token[] {
  return tokens.filter((t) => t.status === 'waiting').sort(byNo);
}

export function servingToken(tokens: Token[]): Token | undefined {
  return tokens.find((t) => t.status === 'serving');
}

/** The next patient to call: lowest waiting token number. */
export function nextToCall(tokens: Token[]): Token | undefined {
  return waitingTokens(tokens)[0];
}

/**
 * Minutes per patient. Uses the clinic's real pace once a few consultations
 * have been timed today, otherwise the clinic's configured default.
 */
export function averageMinutes(tokens: Token[], fallback: number): number {
  const durations = tokens
    .filter((t) => t.status === 'done' && t.calledAt && t.finishedAt)
    .sort((a, b) => (a.finishedAt ?? 0) - (b.finishedAt ?? 0))
    .slice(-ROLLING_SAMPLES)
    .map((t) => ((t.finishedAt ?? 0) - (t.calledAt ?? 0)) / MINUTE)
    // Ignore accidental double-taps on "Call next" (under a minute).
    .filter((m) => m >= 1);
  if (durations.length < MIN_SAMPLES) return fallback;
  const mean = durations.reduce((s, d) => s + d, 0) / durations.length;
  return Math.min(30, Math.max(2, Math.round(mean * 10) / 10));
}

/** Patients ahead of `no`, counting the one currently with the doctor. */
export function aheadOf(snapshot: Pick<PublicSnapshot, 'servingNo' | 'waiting'>, no: number): number {
  const waitingAhead = snapshot.waiting.filter((n) => n < no).length;
  return waitingAhead + (snapshot.servingNo !== null ? 1 : 0);
}

/** Expected epoch ms when token `no` will be called. */
export function expectedCallTime(
  snapshot: Pick<PublicSnapshot, 'servingNo' | 'servingSince' | 'waiting' | 'avgMinutes'>,
  no: number,
  now: number,
): number {
  const avg = snapshot.avgMinutes * MINUTE;
  const waitingAhead = snapshot.waiting.filter((n) => n < no).length;
  let remainingCurrent = 0;
  if (snapshot.servingNo !== null) {
    const elapsed = snapshot.servingSince ? now - snapshot.servingSince : 0;
    // Never promise less than a minute for the patient currently inside.
    remainingCurrent = Math.max(MINUTE, avg - elapsed);
  }
  return now + remainingCurrent + waitingAhead * avg;
}

export function toPublicSnapshot(clinic: Clinic, session: Session, tokens: Token[], now: number): PublicSnapshot {
  return {
    clinicId: clinic.id,
    date: session.date,
    servingNo: session.servingNo,
    servingSince: session.servingSince,
    waiting: waitingTokens(tokens).map((t) => t.no),
    paused: session.paused,
    avgMinutes: averageMinutes(tokens, clinic.avgMinutes),
    onlineLeft: Math.max(0, clinic.onlineCap - session.onlineUsed),
    bookingOpen: isWithinWindow(now, clinic.timezone, clinic.bookingOpensAt, clinic.bookingClosesAt),
    updatedAt: session.updatedAt,
  };
}

export type AlertKind = 'near' | 'turn';
export interface PendingAlert {
  token: Token;
  kind: AlertKind;
  ahead: number;
}

/**
 * Which subscribed patients should get a notification now.
 * Each patient gets at most one "near" and one "turn" alert per token.
 */
export function pendingAlerts(clinic: Clinic, snapshot: PublicSnapshot, tokens: Token[]): PendingAlert[] {
  const alerts: PendingAlert[] = [];
  for (const t of tokens) {
    if (!t.push) continue;
    if (t.status === 'serving' && !t.alertedTurn) {
      alerts.push({ token: t, kind: 'turn', ahead: 0 });
    } else if (t.status === 'waiting' && !t.alertedNear && !snapshot.paused) {
      const ahead = aheadOf(snapshot, t.no);
      if (ahead <= clinic.alertAhead) alerts.push({ token: t, kind: 'near', ahead });
    }
  }
  return alerts;
}
