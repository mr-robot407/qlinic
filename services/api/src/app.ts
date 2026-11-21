import type { Auth, HttpRequest } from './auth.js';
import { AppError } from './repo/types.js';
import type { QueueService } from './service.js';

export interface HttpResponse {
  status: number;
  body: unknown;
}

type Handler = (req: HttpRequest, params: Record<string, string>, body: Record<string, unknown>) => Promise<unknown>;
interface Route {
  method: string;
  pattern: RegExp;
  keys: string[];
  handler: Handler;
}

function compile(path: string): { pattern: RegExp; keys: string[] } {
  const keys: string[] = [];
  const src = path.replace(/:([a-zA-Z]+)/g, (_, k: string) => {
    keys.push(k);
    return '([a-z0-9-]{1,64})';
  });
  return { pattern: new RegExp(`^${src}/?$`), keys };
}

function parseBody(raw: string | undefined): Record<string, unknown> {
  if (!raw) return {};
  try {
    const v = JSON.parse(raw);
    return v && typeof v === 'object' ? (v as Record<string, unknown>) : {};
  } catch {
    throw new AppError(400, 'bad_json', 'Request body must be JSON');
  }
}

export interface AppConfig {
  vapidPublicKey: string;
}

export function createApp(service: QueueService, auth: Auth, config: AppConfig) {
  const routes: Route[] = [];
  const add = (method: string, path: string, handler: Handler) => routes.push({ method, ...compile(path), handler });

  // Public, no sign-in
  add('GET', '/public/config', async () => ({ vapidPublicKey: config.vapidPublicKey }));
  add('POST', '/public/leads', async (_r, _p, b) => service.submitLead(b));
  add('GET', '/public/clinics', async () => ({ clinics: await service.listClinics() }));
  add('GET', '/public/clinics/:slug', async (_r, p) => service.getPublicClinic(p.slug!));

  // Patients, Firebase phone sign-in
  add('POST', '/public/clinics/:slug/tokens', async (r, p, b) => {
    const me = await auth.patient(r);
    return service.book(p.slug!, me.phone, b.name);
  });
  add('GET', '/public/clinics/:slug/tokens/me', async (r, p) => {
    const me = await auth.patient(r);
    return service.myToken(p.slug!, me.phone);
  });
  add('POST', '/public/clinics/:slug/tokens/me/cancel', async (r, p) => {
    const me = await auth.patient(r);
    return service.cancelMine(p.slug!, me.phone);
  });
  add('PUT', '/public/clinics/:slug/tokens/me/push', async (r, p, b) => {
    const me = await auth.patient(r);
    return service.savePush(p.slug!, me.phone, b.subscription);
  });

  add('DELETE', '/public/clinics/:slug/tokens/me/push', async (r, p) => {
    const me = await auth.patient(r);
    return service.clearPush(p.slug!, me.phone);
  });

  // Clinic staff, Cognito sign-in
  add('GET', '/clinic/queue', async (r) => service.staffQueue((await auth.staff(r)).clinicId));
  add('POST', '/clinic/queue/next', async (r) => service.callNext((await auth.staff(r)).clinicId));
  add('POST', '/clinic/queue/no-show', async (r) => service.noShow((await auth.staff(r)).clinicId));
  add('POST', '/clinic/queue/undo', async (r) => service.undo((await auth.staff(r)).clinicId));
  add('POST', '/clinic/tokens/:no/requeue', async (r, p) => service.requeue((await auth.staff(r)).clinicId, p.no));
  add('POST', '/clinic/queue/pause', async (r, _p, b) => service.setPaused((await auth.staff(r)).clinicId, b.paused));
  add('POST', '/clinic/walk-ins', async (r, _p, b) => service.addWalkin((await auth.staff(r)).clinicId, b.name));
  add('PATCH', '/clinic/settings', async (r, _p, b) => service.updateSettings((await auth.staff(r)).clinicId, b));

  return async function handle(req: HttpRequest): Promise<HttpResponse> {
    const path = req.path.replace(/\/+$/, '') || '/';
    try {
      let methodMismatch = false;
      for (const route of routes) {
        const m = route.pattern.exec(path);
        if (!m) continue;
        if (route.method !== req.method.toUpperCase()) {
          methodMismatch = true;
          continue;
        }
        const params = Object.fromEntries(route.keys.map((k, i) => [k, m[i + 1]!]));
        const body = await route.handler(req, params, parseBody(req.body));
        return { status: 200, body };
      }
      if (methodMismatch) return { status: 405, body: { error: { code: 'method_not_allowed', message: 'Method not allowed' } } };
      return { status: 404, body: { error: { code: 'not_found', message: 'Not found' } } };
    } catch (e) {
      if (e instanceof AppError) {
        return { status: e.status, body: { error: { code: e.code, message: e.message, ...(e.details ?? {}) } } };
      }
      console.error('unhandled error', e);
      return { status: 500, body: { error: { code: 'internal', message: 'Something went wrong. Try again.' } } };
    }
  };
}
