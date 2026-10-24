import { describe, expect, it } from 'vitest';
import { aheadOf, averageMinutes, expectedCallTime, pendingAlerts } from '../src/domain/queue.js';
import type { Token } from '../src/domain/types.js';
import { DEMO_CLINIC } from '../src/demo.js';

const MIN = 60_000;
const tok = (no: number, status: Token['status'], extra: Partial<Token> = {}): Token => ({
  clinicId: 'c',
  date: '2026-10-24',
  no,
  name: `P${no}`,
  src: 'online',
  status,
  createdAt: 0,
  ...extra,
});

describe('queue math', () => {
  it('counts the patient inside as ahead', () => {
    expect(aheadOf({ servingNo: 4, waiting: [5, 6, 7] }, 7)).toBe(3);
    expect(aheadOf({ servingNo: null, waiting: [5, 6, 7] }, 5)).toBe(0);
  });

  it('estimates the call time from the current patient’s elapsed time', () => {
    const now = 100 * MIN;
    const snap = { servingNo: 4, servingSince: now - 2 * MIN, waiting: [5, 6], avgMinutes: 6 };
    // 4 min left for the patient inside + 1 waiting ahead × 6 min
    expect(expectedCallTime(snap, 6, now)).toBe(now + 10 * MIN);
  });

  it('uses the real pace after three timed consultations', () => {
    const done = [1, 2, 3].map((n) => tok(n, 'done', { calledAt: n * 10 * MIN, finishedAt: n * 10 * MIN + 4 * MIN }));
    expect(averageMinutes(done.slice(0, 2), 6)).toBe(6);
    expect(averageMinutes(done, 6)).toBe(4);
  });

  it('alerts each subscribed patient once when close, and again on their turn', () => {
    const push = { endpoint: 'https://push.example/x', keys: { p256dh: 'a', auth: 'b' } };
    const tokens = [tok(10, 'serving', { push }), tok(11, 'waiting', { push }), tok(14, 'waiting', { push }), tok(15, 'waiting', { push, alertedNear: true })];
    const snap = { clinicId: 'c', date: 'd', servingNo: 10, servingSince: 0, waiting: [11, 12, 13, 14, 15], paused: false, avgMinutes: 6, onlineLeft: 5, bookingOpen: true, updatedAt: 0 };
    const alerts = pendingAlerts(DEMO_CLINIC, snap, tokens).map((a) => `${a.token.no}:${a.kind}`);
    expect(alerts).toEqual(['10:turn', '11:near']);
  });
});
