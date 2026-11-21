import type { PublicClinic, Snapshot } from './types';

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
  // en-IN prints "pm"; clinic session labels use "PM"
  new Intl.DateTimeFormat('en-IN', { timeZone: 'Asia/Kolkata', hour: 'numeric', minute: '2-digit' }).format(new Date(ms)).toUpperCase();

/** "16:00" → "4:00 PM", the same style as clock(). */
export function hhmm(t: string): string {
  const [h = 0, m = 0] = t.split(':').map(Number);
  return `${h % 12 || 12}:${String(m).padStart(2, '0')} ${h < 12 ? 'AM' : 'PM'}`;
}

/** Clinic-local "HH:MM", comparable with the clinic's booking hours. */
// shortcut: assumes Asia/Kolkata like clock(); expose the clinic's timezone if clinics outside IST sign up
export const clinicTime = (now: number) =>
  new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Kolkata', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(new Date(now));

/** Whether the clinic's booking window is open right now. Same rule as the API's isWithinWindow. */
export function bookingOpenAt(clinic: Pick<PublicClinic, 'bookingOpensAt' | 'bookingClosesAt'>, now: number): boolean {
  const t = clinicTime(now);
  return t >= clinic.bookingOpensAt && t < clinic.bookingClosesAt;
}

/** Every word must appear in the doctor's name, specialty or area. "sameer karan" finds Dr. Sameer Wani in Karan Nagar. */
export const matches = (c: Pick<PublicClinic, 'doctorName' | 'specialty' | 'area'>, q: string) => {
  const hay = ` ${c.doctorName} ${c.specialty} ${c.area} `.toLowerCase();
  return q.toLowerCase().split(/\s+/).every((w) => hay.includes(w) || (PLAIN[w] !== undefined && hay.includes(PLAIN[w])));
};

// Everyday words patients type, mapped to how clinics write the specialty.
const PLAIN: Record<string, string> = {
  skin: 'dermat', hair: 'dermat', child: 'paediatric', children: 'paediatric', kids: 'paediatric', baby: 'paediatric',
  ear: ' ent ', nose: ' ent ', throat: ' ent ', heart: 'cardio', bone: 'ortho', bones: 'ortho', eye: 'ophthal', eyes: 'ophthal',
  teeth: 'dent', tooth: 'dent', women: 'gynae', pregnancy: 'gynae', fever: 'general',
};

/** Today's date at the clinic, YYYY-MM-DD, the same form as Snapshot.date. */
export const clinicDate = (now: number) => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' }).format(new Date(now));
