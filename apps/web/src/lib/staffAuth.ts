import { config } from '../config';

/**
 * Receptionist sign-in. Production: Amazon Cognito (email + password).
 * Local dev: any email; the password is the clinic id (e.g. "demo-clinic").
 */
interface Session {
  idToken: string;
  refreshToken?: string;
  expiresAt: number;
  email: string;
}

const KEY = 'qlinic.staff';

function load(): Session | null {
  try {
    const raw = localStorage.getItem(KEY);
    return raw ? (JSON.parse(raw) as Session) : null;
  } catch {
    return null;
  }
}
function save(s: Session | null) {
  try {
    if (s) localStorage.setItem(KEY, JSON.stringify(s));
    else localStorage.removeItem(KEY);
  } catch {}
}

async function cognito(target: string, body: unknown) {
  const res = await fetch(`https://cognito-idp.${config.cognito.region}.amazonaws.com/`, {
    method: 'POST',
    headers: {
      'content-type': 'application/x-amz-json-1.1',
      'x-amz-target': `AWSCognitoIdentityProviderService.${target}`,
    },
    body: JSON.stringify(body),
  });
  const data = (await res.json().catch(() => ({}))) as Record<string, any>;
  if (!res.ok) {
    const type = String(data.__type ?? '');
    if (type.includes('NotAuthorized') || type.includes('UserNotFound')) throw new Error('Email or password is incorrect.');
    if (type.includes('PasswordResetRequired')) throw new Error('Your password needs to be reset. Contact Qlinik support.');
    throw new Error('Couldn’t sign in. Try again.');
  }
  return data;
}

export const staffAuth = {
  current(): Session | null {
    return load();
  },

  async signIn(email: string, password: string): Promise<Session> {
    if (config.devAuth) {
      const s = { idToken: `dev-staff:${password.trim()}`, expiresAt: Date.now() + 86_400_000 * 30, email };
      save(s);
      return s;
    }
    const data = await cognito('InitiateAuth', {
      AuthFlow: 'USER_PASSWORD_AUTH',
      ClientId: config.cognito.clientId,
      AuthParameters: { USERNAME: email.trim(), PASSWORD: password },
    });
    if (data.ChallengeName) throw new Error('This account needs setup by Qlinik before first sign-in.');
    const r = data.AuthenticationResult;
    const s: Session = {
      idToken: r.IdToken,
      refreshToken: r.RefreshToken,
      expiresAt: Date.now() + (r.ExpiresIn - 60) * 1000,
      email: email.trim(),
    };
    save(s);
    return s;
  },

  /** A valid ID token, refreshed when close to expiry. Null means sign in again. */
  async token(): Promise<string | null> {
    const s = load();
    if (!s) return null;
    if (Date.now() < s.expiresAt) return s.idToken;
    if (!s.refreshToken) return null;
    try {
      const data = await cognito('InitiateAuth', {
        AuthFlow: 'REFRESH_TOKEN_AUTH',
        ClientId: config.cognito.clientId,
        AuthParameters: { REFRESH_TOKEN: s.refreshToken },
      });
      const r = data.AuthenticationResult;
      const next = { ...s, idToken: r.IdToken, expiresAt: Date.now() + (r.ExpiresIn - 60) * 1000 };
      save(next);
      return next.idToken;
    } catch {
      save(null);
      return null;
    }
  },

  signOut() {
    save(null);
  },
};
