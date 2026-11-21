/**
 * Local development API. Runs the same router as AWS with an in-memory
 * database and dev sign-in, so the web app works without any cloud setup.
 *
 *   npm run dev:api   ->  http://localhost:8787
 */
import { createServer } from 'node:http';
import { createApp } from '../app.js';
import { DevAuth } from '../auth.js';
import { DEMO_CLINIC, DEMO_WALKINS } from '../demo.js';
import { LocalNotifier } from '../notify.js';
import { MemoryRepo } from '../repo/memory.js';
import { QueueService } from '../service.js';

const PORT = Number(process.env.PORT ?? 8787);
const ORIGIN = process.env.WEB_ORIGIN ?? 'http://localhost:5173';

const repo = new MemoryRepo();
const service = new QueueService(repo, new LocalNotifier(), Date.now, ORIGIN);
const app = createApp(service, new DevAuth(), { vapidPublicKey: process.env.VAPID_PUBLIC_KEY ?? '' });

await repo.putClinic(DEMO_CLINIC);
// Local-only sample clinics so the home-page directory has something to search. Never deployed.
const sample = [
  { id: 'dev-ent', slug: 'dr-nusrat-qadri', doctorName: 'Dr. Nusrat Qadri', specialty: 'ENT · MS', area: 'Rajbagh, Srinagar', bookingOpensAt: '00:00', bookingClosesAt: '23:59' },
  { id: 'dev-skin', slug: 'dr-aamir-shah', doctorName: 'Dr. Aamir Shah', specialty: 'Dermatologist · MD', area: 'Lal Chowk, Srinagar', bookingOpensAt: '00:00', bookingClosesAt: '00:01' },
  { id: 'dev-gp', slug: 'dr-farhana-mir', doctorName: 'Dr. Farhana Mir', specialty: 'General physician · MBBS', area: 'Hyderpora, Srinagar', bookingOpensAt: '00:00', bookingClosesAt: '23:59' },
];
for (const c of sample) await repo.putClinic({ ...DEMO_CLINIC, ...c, sessionLabel: 'Morning OPD · 10:00 AM–1:00 PM' });
for (const name of DEMO_WALKINS.slice(0, 3)) await service.addWalkin('dev-ent', name);
await service.callNext('dev-ent');
for (const name of DEMO_WALKINS) await service.addWalkin(DEMO_CLINIC.id, name);
await service.callNext(DEMO_CLINIC.id);

const server = createServer(async (req, res) => {
  const chunks: Buffer[] = [];
  for await (const c of req) chunks.push(c as Buffer);
  const cors = {
    'access-control-allow-origin': '*',
    'access-control-allow-headers': 'authorization, content-type',
    'access-control-allow-methods': 'GET, POST, PUT, PATCH, DELETE, OPTIONS',
  };
  if (req.method === 'OPTIONS') {
    res.writeHead(204, cors).end();
    return;
  }
  const url = new URL(req.url ?? '/', `http://localhost:${PORT}`);
  const result = await app({
    method: req.method ?? 'GET',
    path: url.pathname,
    headers: Object.fromEntries(Object.entries(req.headers).map(([k, v]) => [k, Array.isArray(v) ? v[0] : v])),
    body: chunks.length ? Buffer.concat(chunks).toString('utf8') : undefined,
  });
  res.writeHead(result.status, { 'content-type': 'application/json', ...cors }).end(JSON.stringify(result.body));
});

server.listen(PORT, () => {
  console.log(`Qlinik API (local, in-memory) on http://localhost:${PORT}`);
  console.log(`Demo clinic: ${ORIGIN}/c/${DEMO_CLINIC.slug}   Console: ${ORIGIN}/console`);
});
