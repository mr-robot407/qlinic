import type { Snapshot } from './types';

const MINUTE = 60_000;

/** Same rules as the API (services/api/src/domain/queue.ts). */
export function aheadOf(s: Pick<Snapshot, 'servingNo' | 'waiting'>, no: number): number {
  return s.waiting.filter((n) => n < no).length + (s.servingNo !== null ? 1 : 0);
}

export function expectedCallTime(s: Snapshot, no: number, now: number): number {
  const avg = s.avgMinutes * MINUTE;
  const waitingAhead = s.waiting.filter((n) => n < no).length;
  let remainingCurrent = 0;
  if (s.servingNo !== null) {
    const elapsed = s.servingSince ? now - s.servingSince : 0;
    remainingCurrent = Math.max(MINUTE, avg - elapsed);
  }
  return now + remainingCurrent + waitingAhead * avg;
}

export function waitIfBookedNow(s: Snapshot, now: number): number {
  const lastNo = Math.max(s.servingNo ?? 0, ...s.waiting, 0) + 1;
  return Math.round((expectedCallTime(s, lastNo, now) - now) / MINUTE);
}

export const clock = (ms: number) =>
  new Intl.DateTimeFormat('en-IN', { timeZone: 'Asia/Kolkata', hour: 'numeric', minute: '2-digit' }).format(new Date(ms));
