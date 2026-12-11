import { config, DEV_OTP } from '../config';

/**
 * Patient sign-in. A verified phone number is always required: the API rejects any
 * token without a phone_number claim (services/api/src/auth.ts) and the queue is keyed
 * by phone. Google and email sign-in therefore end in a one-time phone link, after
 * which that account's token carries the claim and returning visits cost no SMS.
 * Production: Firebase. Local dev: any number, code 123456.
 */
export interface PatientAuth {
  /** Current ID token, refreshed as needed. Null when signed out. */
  getToken(): Promise<string | null>;
  phone(): Promise<string | null>;
  /** Signed in, but with no phone yet, so the API will refuse the token until it is linked. */
  needsPhone(): Promise<boolean>;
  signInWithGoogle(): Promise<void>;
  signInWithEmail(email: string, password: string): Promise<void>;
  signUpWithEmail(email: string, password: string): Promise<void>;
  /** Starts phone verification: links to the signed-in account, or signs in by phone alone. */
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
    async needsPhone() {
      return false;
    },
    async signInWithGoogle() {
      throw new Error('Google sign-in needs the real Firebase project. Run the app against AWS to test it.');
    },
    async signInWithEmail() {
      throw new Error('Email sign-in needs the real Firebase project. Run the app against AWS to test it.');
    },
    async signUpWithEmail() {
      throw new Error('Email sign-in needs the real Firebase project. Run the app against AWS to test it.');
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
    if (code.includes('invalid-verification-code')) return new Error('That code doesn’t match. Check the SMS and try again.');
    if (code.includes('code-expired')) return new Error('That code has expired. Send a new one.');
    if (code.includes('too-many-requests')) return new Error('Too many attempts. Wait a few minutes and try again.');
    if (code.includes('invalid-phone-number')) return new Error('Enter a valid 10-digit mobile number.');
    if (code.includes('popup-closed-by-user') || code.includes('cancelled-popup-request')) return new Error('Sign-in was cancelled.');
    if (code.includes('popup-blocked')) return new Error('Your browser blocked the sign-in window. Allow pop-ups and try again.');
    if (code.includes('email-already-in-use')) return new Error('That email already has an account. Sign in instead.');
    if (code.includes('weak-password')) return new Error('Use a password of at least 6 characters.');
    if (code.includes('invalid-email')) return new Error('Enter a valid email address.');
    if (code.includes('account-exists-with-different-credential')) return new Error('That email is already signed in another way. Use the method you used before.');
    if (code.includes('credential-already-in-use')) return new Error('That mobile number already belongs to another account.');
    if (code.includes('wrong-password') || code.includes('invalid-credential') || code.includes('user-not-found'))
      return new Error('That email and password don’t match.');
    if (code.includes('unauthorized-domain')) return new Error('This site is not authorised for sign-in yet.');
    return new Error('Couldn’t sign you in. Please try again.');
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
    async needsPhone() {
      const { auth } = await ready;
      return !!auth.currentUser && !auth.currentUser.phoneNumber;
    },
    async signInWithGoogle() {
      const { auth, fb } = await ready;
      const provider = new fb.GoogleAuthProvider();
      provider.setCustomParameters({ prompt: 'select_account' });
      try {
        await fb.signInWithPopup(auth, provider);
      } catch (e) {
        throw friendly(e);
      }
    },
    async signInWithEmail(email, password) {
      const { auth, fb } = await ready;
      try {
        await fb.signInWithEmailAndPassword(auth, email, password);
      } catch (e) {
        throw friendly(e);
      }
    },
    async signUpWithEmail(email, password) {
      const { auth, fb } = await ready;
      try {
        await fb.createUserWithEmailAndPassword(auth, email, password);
      } catch (e) {
        throw friendly(e);
      }
    },
    async sendOtp(phone, containerId) {
      const { auth, fb } = await ready;
      try {
        verifier?.clear();
        verifier = new fb.RecaptchaVerifier(auth, containerId, { size: 'invisible' });
        // Link to the Google/email account when there is one, so a single account ends up
        // holding the phone_number claim the API requires. A fresh phone sign-in would
        // instead create a second account and lose the first.
        const user = auth.currentUser;
        confirmation =
          user && !user.phoneNumber
            ? await fb.linkWithPhoneNumber(user, phone, verifier)
            : await fb.signInWithPhoneNumber(auth, phone, verifier);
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
