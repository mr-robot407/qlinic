import { config, DEV_OTP } from '../config';

/**
 * Patient sign-in with a phone OTP.
 * Production: Firebase Phone Auth (Google sends the SMS).
 * Local dev: any number, code 123456.
 */
export interface PatientAuth {
  /** Current ID token, refreshed as needed. Null when signed out. */
  getToken(): Promise<string | null>;
  phone(): Promise<string | null>;
  sendOtp(phoneE164: string, recaptchaContainerId: string): Promise<void>;
  verifyOtp(code: string): Promise<void>;
  signOut(): Promise<void>;
}

const DEV_KEY = 'qlinic.devPhone';

function devAuth(): PatientAuth {
  let pending: string | null = null;
  const read = () => {
    try {
      return localStorage.getItem(DEV_KEY);
    } catch {
      return null;
    }
  };
  return {
    async getToken() {
      const p = read();
      return p ? `dev-phone:${p}` : null;
    },
    async phone() {
      return read();
    },
    async sendOtp(phone) {
      pending = phone;
    },
    async verifyOtp(code) {
      if (code !== DEV_OTP || !pending) throw new Error('That code doesn’t match. Check the SMS and try again.');
      try {
        localStorage.setItem(DEV_KEY, pending);
      } catch {}
    },
    async signOut() {
      try {
        localStorage.removeItem(DEV_KEY);
      } catch {}
    },
  };
}

function firebaseAuth(): PatientAuth {
  // Firebase loads only on patient pages, so the console and TV screens stay light.
  const ready = (async () => {
    const [{ initializeApp }, fb] = await Promise.all([import('firebase/app'), import('firebase/auth')]);
    const app = initializeApp(config.firebase);
    const auth = fb.getAuth(app);
    auth.languageCode = 'en';
    await auth.authStateReady();
    return { auth, fb };
  })();
  let confirmation: import('firebase/auth').ConfirmationResult | null = null;
  let verifier: import('firebase/auth').RecaptchaVerifier | null = null;

  const friendly = (e: unknown) => {
    const code = (e as { code?: string }).code ?? '';
    // Always log the raw code: the fallback message alone cannot be diagnosed from a report.
    console.error('[patient sign-in]', code || e);
    if (code.includes('invalid-verification-code')) return new Error('That code doesn’t match. Check the SMS and try again.');
    if (code.includes('code-expired')) return new Error('That code has expired. Send a new one.');
    if (code.includes('too-many-requests')) return new Error('Too many attempts. Wait a few minutes and try again.');
    if (code.includes('invalid-phone-number')) return new Error('Enter a valid 10-digit mobile number.');
    // Setup problems, not patient mistakes: telling someone to check their number sends
    // them round a loop they cannot win, so name the real state and offer the desk.
    if (code.includes('billing-not-enabled') || code.includes('operation-not-allowed') || code.includes('quota-exceeded'))
      return new Error(`SMS sign-in is not active for this clinic yet. Please get a walk-in token at the desk. (${code})`);
    if (code.includes('unauthorized-domain') || code.includes('captcha') || code.includes('argument-error'))
      return new Error(`Sign-in is misconfigured on this site. Please get a walk-in token at the desk. (${code})`);
    if (code.includes('network-request-failed')) return new Error('No internet connection. Check your network and try again.');
    return new Error(`Couldn’t send the code. Please try again, or get a walk-in token at the desk.${code ? ` (${code})` : ''}`);
  };

  return {
    async getToken() {
      const { auth } = await ready;
      return auth.currentUser ? auth.currentUser.getIdToken() : null;
    },
    async phone() {
      const { auth } = await ready;
      return auth.currentUser?.phoneNumber ?? null;
    },
    async sendOtp(phone, containerId) {
      const { auth, fb } = await ready;
      try {
        verifier?.clear();
        verifier = new fb.RecaptchaVerifier(auth, containerId, { size: 'invisible' });
        confirmation = await fb.signInWithPhoneNumber(auth, phone, verifier);
      } catch (e) {
        verifier?.clear();
        verifier = null;
        throw friendly(e);
      }
    },
    async verifyOtp(code) {
      if (!confirmation) throw new Error('Send the code first.');
      try {
        await confirmation.confirm(code);
      } catch (e) {
        throw friendly(e);
      }
    },
    async signOut() {
      const { auth } = await ready;
      await auth.signOut();
    },
  };
}

let instance: PatientAuth | null = null;
export function patientAuth(): PatientAuth {
  instance ??= config.devAuth ? devAuth() : firebaseAuth();
  return instance;
}
