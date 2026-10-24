import { createRemoteJWKSet, jwtVerify } from 'jose';
import { errors } from './repo/types.js';

export interface HttpRequest {
  method: string;
  path: string;
  headers: Record<string, string | undefined>;
  body?: string;
  /** JWT claims already verified by API Gateway's authorizer (staff routes in AWS). */
  claims?: Record<string, unknown>;
}

export interface PatientIdentity {
  uid: string;
  phone: string;
}
export interface StaffIdentity {
  sub: string;
  clinicId: string;
  email?: string;
}

export interface Auth {
  patient(req: HttpRequest): Promise<PatientIdentity>;
  staff(req: HttpRequest): Promise<StaffIdentity>;
}

function bearer(req: HttpRequest): string | null {
  const h = req.headers['authorization'] ?? req.headers['Authorization'];
  if (!h) return null;
  const m = /^Bearer\s+(.+)$/i.exec(h);
  return m?.[1]?.trim() ?? null;
}

const E164 = /^\+[1-9]\d{7,14}$/;

/**
 * Production auth.
 * Patients: Firebase Phone Auth ID token, verified against Google's public keys.
 * Staff: Cognito ID token, already verified by the API Gateway JWT authorizer.
 */
export class ProdAuth implements Auth {
  private jwks = createRemoteJWKSet(
    new URL('https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com'),
  );

  constructor(private readonly firebaseProjectId: string) {
    if (!firebaseProjectId) throw new Error('FIREBASE_PROJECT_ID is required');
  }

  async patient(req: HttpRequest): Promise<PatientIdentity> {
    const token = bearer(req);
    if (!token) throw errors.unauthorized();
    try {
      const { payload } = await jwtVerify(token, this.jwks, {
        issuer: `https://securetoken.google.com/${this.firebaseProjectId}`,
        audience: this.firebaseProjectId,
      });
      const phone = payload.phone_number;
      if (typeof phone !== 'string' || !E164.test(phone) || !payload.sub) throw errors.unauthorized();
      return { uid: payload.sub, phone };
    } catch {
      throw errors.unauthorized();
    }
  }

  async staff(req: HttpRequest): Promise<StaffIdentity> {
    const c = req.claims;
    const clinicId = c?.['custom:clinicId'];
    if (!c || typeof c.sub !== 'string') throw errors.unauthorized();
    if (typeof clinicId !== 'string' || !clinicId) throw errors.forbidden();
    return { sub: c.sub, clinicId, email: typeof c.email === 'string' ? c.email : undefined };
  }
}

/**
 * Local development only. Accepts "Bearer dev-phone:+919876543210" for patients
 * and "Bearer dev-staff:<clinicId>" for staff. Never enabled in AWS.
 */
export class DevAuth implements Auth {
  async patient(req: HttpRequest): Promise<PatientIdentity> {
    const t = bearer(req);
    const phone = t?.startsWith('dev-phone:') ? t.slice('dev-phone:'.length) : '';
    if (!E164.test(phone)) throw errors.unauthorized();
    return { uid: `dev-${phone}`, phone };
  }
  async staff(req: HttpRequest): Promise<StaffIdentity> {
    const t = bearer(req);
    const clinicId = t?.startsWith('dev-staff:') ? t.slice('dev-staff:'.length) : '';
    if (!clinicId) throw errors.unauthorized();
    return { sub: `dev-${clinicId}`, clinicId };
  }
}
