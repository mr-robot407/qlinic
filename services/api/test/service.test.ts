import { beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../src/app.js';
import { DevAuth } from '../src/auth.js';
import { DEMO_CLINIC } from '../src/demo.js';
import { LocalNotifier } from '../src/notify.js';
import { MemoryRepo } from '../src/repo/memory.js';
import { QueueService } from '../src/service.js';

const MIN = 60_000;
const slug = DEMO_CLINIC.slug;

function setup() {
  let now = Date.UTC(2026, 9, 24, 12, 0); // 5:30 PM IST
  const repo = new MemoryRepo();
  const notifier = new LocalNotifier(null, true);
  const service = new QueueService(repo, notifier, () => now);
  const app = createApp(service, new DevAuth(), { vapidPublicKey: 'test' });
  const call = async (method: string, path: string, opts: { as?: string; body?: unknown } = {}) =>
    app({
      method,
      path,
      headers: opts.as ? { authorization: `Bearer ${opts.as}` } : {},
      body: opts.body === undefined ? undefined : JSON.stringify(opts.body),
    });
  const staff = `dev-staff:${DEMO_CLINIC.id}`;
  const patient = (n: number) => `dev-phone:+9191037849${String(n).padStart(2, '0')}`;
  return { repo, notifier, service, call, staff, patient, tick: (m: number) => (now += m * MIN) };
}

describe('Qlinik API', () => {
  let t: ReturnType<typeof setup>;
  beforeEach(async () => {
    t = setup();
    await t.repo.putClinic({ ...DEMO_CLINIC, onlineCap: 2 });
  });

  it('stores a clinic set-up request and rejects bad input per field', async () => {
    const ok = await t.call('POST', '/public/leads', { body: { name: ' Dr  Wani ', clinic: 'Wani Child Clinic', phone: '098765 43210' } });
    expect(ok.status).toBe(200);
    expect(t.repo.leads).toHaveLength(1);
    expect(t.repo.leads[0]).toMatchObject({ name: 'Dr Wani', phone: '+919876543210' });
    const bad = await t.call('POST', '/public/leads', { body: { name: 'A', clinic: 'X clinic', phone: '12345' } });
    expect(bad.status).toBe(400);
    expect((bad.body as { error: { field: string } }).error.field).toBe('name');
    const phone = await t.call('POST', '/public/leads', { body: { name: 'Asif', clinic: 'X clinic', phone: '12345' } });
    expect((phone.body as { error: { field: string } }).error.field).toBe('phone');
    const bot = await t.call('POST', '/public/leads', { body: { name: 'Bot', clinic: 'Spam', phone: '9876543210', website: 'x.com' } });
    expect(bot.status).toBe(200);
    expect(t.repo.leads).toHaveLength(1);
  });

  it('lists clinics with their live queue and no patient data', async () => {
    await t.call('POST', '/clinic/walk-ins', { as: t.staff, body: { name: 'Irfan Mir' } });
    const r = await t.call('GET', '/public/clinics');
    expect(r.status).toBe(200);
    const { clinics } = r.body as { clinics: { clinic: { slug: string }; snapshot: { waiting: number[] } }[] };
    expect(clinics).toHaveLength(1);
    expect(clinics[0]!.clinic.slug).toBe(slug);
    expect(clinics[0]!.snapshot.waiting).toEqual([1]);
    expect(JSON.stringify(r.body)).not.toContain('Irfan');
  });

  it('shows a clinic publicly without names or phones', async () => {
    await t.call('POST', '/clinic/walk-ins', { as: t.staff, body: { name: 'Irfan Mir' } });
    const r = await t.call('GET', `/public/clinics/${slug}`);
    expect(r.status).toBe(200);
    expect(JSON.stringify(r.body)).not.toContain('Irfan');
    expect((r.body as any).snapshot.waiting).toEqual([1]);
  });

  it('books one token per phone and enforces the online cap', async () => {
    const a = await t.call('POST', `/public/clinics/${slug}/tokens`, { as: t.patient(1), body: { name: 'Aasim Nizam' } });
    expect(a.status).toBe(200);
    expect((a.body as any).token.no).toBe(1);

    const again = await t.call('POST', `/public/clinics/${slug}/tokens`, { as: t.patient(1), body: { name: 'Aasim' } });
    expect(again.status).toBe(409);
    expect((again.body as any).error).toMatchObject({ code: 'duplicate_phone', tokenNo: 1 });

    await t.call('POST', `/public/clinics/${slug}/tokens`, { as: t.patient(2), body: { name: 'Saima Lone' } });
    const full = await t.call('POST', `/public/clinics/${slug}/tokens`, { as: t.patient(3), body: { name: 'Tariq Dar' } });
    expect((full.body as any).error.code).toBe('online_full');

    // Walk-ins are never blocked by the online cap.
    const w = await t.call('POST', '/clinic/walk-ins', { as: t.staff, body: { name: 'Rubina Shah' } });
    expect((w.body as any).issued.no).toBe(3);
  });

  it('rejects requests without sign-in', async () => {
    expect((await t.call('POST', `/public/clinics/${slug}/tokens`, { body: { name: 'X Y' } })).status).toBe(401);
    expect((await t.call('GET', '/clinic/queue')).status).toBe(401);
  });

  it('moves the queue and keeps the patient’s view in sync', async () => {
    await t.call('POST', '/clinic/walk-ins', { as: t.staff, body: { name: 'Zainab Rather' } });
    await t.call('POST', '/clinic/walk-ins', { as: t.staff, body: { name: 'Irfan Mir' } });
    await t.call('POST', `/public/clinics/${slug}/tokens`, { as: t.patient(1), body: { name: 'Aasim Nizam' } });

    await t.call('POST', '/clinic/queue/next', { as: t.staff }); // 1 in
    let me = (await t.call('GET', `/public/clinics/${slug}/tokens/me`, { as: t.patient(1) })).body as any;
    expect(me.token).toMatchObject({ no: 3, status: 'waiting', ahead: 2 });

    t.tick(5);
    await t.call('POST', '/clinic/queue/no-show', { as: t.staff }); // 1 done? no: 1 marked no-show, 2 in
    await t.call('POST', '/clinic/queue/next', { as: t.staff }); // 2 done, 3 in
    me = (await t.call('GET', `/public/clinics/${slug}/tokens/me`, { as: t.patient(1) })).body as any;
    expect(me.token.status).toBe('serving');

    const q = (await t.call('GET', '/clinic/queue', { as: t.staff })).body as any;
    expect(q.tokens.map((x: any) => `${x.no}:${x.status}`)).toEqual(['1:noshow', '2:done', '3:serving']);
    expect(q.session.seen).toBe(1);
    expect(q.tokens[2].phoneLast4).toBe('4901');
  });

  it('does not move a paused queue', async () => {
    await t.call('POST', '/clinic/walk-ins', { as: t.staff, body: { name: 'Zainab Rather' } });
    await t.call('POST', '/clinic/queue/pause', { as: t.staff, body: { paused: true } });
    const r = await t.call('POST', '/clinic/queue/next', { as: t.staff });
    expect((r.body as any).error.code).toBe('paused');
  });

  it('sends a leave-now alert and a your-turn alert to subscribed patients', async () => {
    for (const n of ['A One', 'B Two', 'C Three', 'D Four']) await t.call('POST', '/clinic/walk-ins', { as: t.staff, body: { name: n } });
    await t.call('POST', `/public/clinics/${slug}/tokens`, { as: t.patient(1), body: { name: 'Aasim Nizam' } }); // token 5
    await t.call('PUT', `/public/clinics/${slug}/tokens/me/push`, {
      as: t.patient(1),
      body: { subscription: { endpoint: 'https://push.example/abc', keys: { p256dh: 'p', auth: 'a' } } },
    });
    expect(t.notifier.sent).toHaveLength(0); // 4 ahead, alert threshold is 3

    await t.call('POST', '/clinic/queue/next', { as: t.staff }); // 1 in -> 4 ahead (1 inside + 2,3,4)
    expect(t.notifier.sent).toHaveLength(0);
    await t.call('POST', '/clinic/queue/next', { as: t.staff }); // 2 in -> 3 ahead
    expect(t.notifier.sent.map((s) => s.payload.title)).toEqual(['Leave now for your visit']);
    await t.call('POST', '/clinic/queue/next', { as: t.staff });
    await t.call('POST', '/clinic/queue/next', { as: t.staff });
    expect(t.notifier.sent).toHaveLength(1); // not repeated
    await t.call('POST', '/clinic/queue/next', { as: t.staff }); // 5 in
    expect(t.notifier.sent.map((s) => s.payload.title)).toEqual(['Leave now for your visit', 'It’s your turn']);
  });

  it('lets a patient cancel and book again', async () => {
    await t.call('POST', `/public/clinics/${slug}/tokens`, { as: t.patient(1), body: { name: 'Aasim Nizam' } });
    const c = await t.call('POST', `/public/clinics/${slug}/tokens/me/cancel`, { as: t.patient(1) });
    expect(c.status).toBe(200);
    const again = await t.call('POST', `/public/clinics/${slug}/tokens`, { as: t.patient(1), body: { name: 'Aasim Nizam' } });
    expect((again.body as any).token.no).toBe(2);
  });

  it('turns alerts off again', async () => {
    await t.call('POST', `/public/clinics/${slug}/tokens`, { as: t.patient(1), body: { name: 'Aasim' } });
    const sub = { endpoint: 'https://push.example/x', keys: { p256dh: 'a', auth: 'b' } };
    await t.call('PUT', `/public/clinics/${slug}/tokens/me/push`, { as: t.patient(1), body: { subscription: sub } });
    const on = await t.call('GET', `/public/clinics/${slug}/tokens/me`, { as: t.patient(1) });
    expect((on.body as { token: { alertsOn: boolean } }).token.alertsOn).toBe(true);
    expect((await t.call('DELETE', `/public/clinics/${slug}/tokens/me/push`, { as: t.patient(1) })).status).toBe(200);
    const off = await t.call('GET', `/public/clinics/${slug}/tokens/me`, { as: t.patient(1) });
    expect((off.body as { token: { alertsOn: boolean } }).token.alertsOn).toBe(false);
  });

  it('undoes the last call and puts a no-show back in the queue', async () => {
    type Q = { session: { servingNo: number | null; seen: number }; tokens: { no: number; status: string }[] };
    const status = (q: Q) => q.tokens.map((x) => x.status);
    for (const name of ['One', 'Two', 'Three']) await t.call('POST', '/clinic/walk-ins', { as: t.staff, body: { name } });
    expect((await t.call('POST', '/clinic/queue/undo', { as: t.staff })).status).toBe(400); // nothing yet
    await t.call('POST', '/clinic/queue/next', { as: t.staff }); // 1 with doctor
    t.tick(5);
    await t.call('POST', '/clinic/queue/next', { as: t.staff }); // 1 done, 2 with doctor
    let q = (await t.call('POST', '/clinic/queue/undo', { as: t.staff })).body as Q;
    expect(status(q)).toEqual(['serving', 'waiting', 'waiting']);
    expect(q.session).toMatchObject({ servingNo: 1, seen: 0 });
    // Undo again only takes back the first call; it never reaches further into the past.
    q = (await t.call('POST', '/clinic/queue/undo', { as: t.staff })).body as Q;
    expect(status(q)).toEqual(['waiting', 'waiting', 'waiting']);
    expect(q.session.servingNo).toBeNull();

    await t.call('POST', '/clinic/queue/next', { as: t.staff });
    t.tick(1);
    await t.call('POST', '/clinic/queue/no-show', { as: t.staff }); // 1 missed, 2 with doctor
    expect((await t.call('POST', '/clinic/tokens/2/requeue', { as: t.staff })).status).toBe(400);
    q = (await t.call('POST', '/clinic/tokens/1/requeue', { as: t.staff })).body as Q;
    expect(status(q)).toEqual(['waiting', 'serving', 'waiting']);
    t.tick(1);
    q = (await t.call('POST', '/clinic/queue/next', { as: t.staff })).body as Q;
    expect(status(q)).toEqual(['serving', 'done', 'waiting']); // the returned patient is called before token 3
  });

  it('lets the clinic edit its details and rejects bad hours', async () => {
    const ok = await t.call('PATCH', '/clinic/settings', { as: t.staff, body: { room: ' Room 5 ', address: 'Near SMHS, Karan Nagar', phone: '0194 2450000', bookingOpensAt: '09:00', bookingClosesAt: '13:00' } });
    expect(ok.status).toBe(200);
    const pub = (await t.call('GET', `/public/clinics/${slug}`)).body as { clinic: Record<string, string> };
    expect(pub.clinic).toMatchObject({ room: 'Room 5', address: 'Near SMHS, Karan Nagar', phone: '0194 2450000', bookingOpensAt: '09:00' });
    expect((await t.call('PATCH', '/clinic/settings', { as: t.staff, body: { bookingClosesAt: '08:00' } })).status).toBe(400);
    expect((await t.call('PATCH', '/clinic/settings', { as: t.staff, body: { bookingOpensAt: '9am' } })).status).toBe(400);
    expect((await t.call('PATCH', '/clinic/settings', { as: t.staff, body: { phone: 'call me' } })).status).toBe(400);
  });

  it('validates input', async () => {
    const r = await t.call('POST', `/public/clinics/${slug}/tokens`, { as: t.patient(1), body: { name: ' ' } });
    expect(r.status).toBe(400);
    const s = await t.call('PATCH', '/clinic/settings', { as: t.staff, body: { avgMinutes: 0 } });
    expect(s.status).toBe(400);
    expect((await t.call('GET', '/public/clinics/nope')).status).toBe(404);
  });
});

describe('lead notifications', () => {
  const lead = { name: 'Aasim', clinic: 'Dr. Wani’s Child Clinic', phone: '9876543210', area: 'Karan Nagar' };

  it('emails the team with the clinic’s details', async () => {
    const repo = new MemoryRepo();
    const notifier = new LocalNotifier(null, true);
    const sent: { subject: string; body: string }[] = [];
    notifier.alertOps = async (subject, body) => void sent.push({ subject, body });
    await new QueueService(repo, notifier, () => 0).submitLead({ ...lead, message: 'Two doctors' });

    expect(sent).toHaveLength(1);
    expect(sent[0]!.subject).toContain('Dr. Wani’s Child Clinic');
    expect(sent[0]!.body).toContain('+919876543210');
    expect(sent[0]!.body).toContain('Karan Nagar');
    expect(sent[0]!.body).toContain('Two doctors');
  });

  it('keeps the lead and answers ok when the email fails', async () => {
    const repo = new MemoryRepo();
    const notifier = new LocalNotifier(null, true);
    notifier.alertOps = async () => {
      throw new Error('SNS is down');
    };
    const r = await new QueueService(repo, notifier, () => 0).submitLead(lead);
    expect(r).toEqual({ ok: true });
    expect(repo.leads).toHaveLength(1);
    expect(repo.leads[0]!.phone).toBe('+919876543210');
  });

  it('sends nothing for a bot that fills the honeypot', async () => {
    const repo = new MemoryRepo();
    const notifier = new LocalNotifier(null, true);
    let called = 0;
    notifier.alertOps = async () => void called++;
    await new QueueService(repo, notifier, () => 0).submitLead({ ...lead, website: 'http://spam.example' });
    expect(called).toBe(0);
  });
});
