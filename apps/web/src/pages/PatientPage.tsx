import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { Link, useParams } from 'react-router-dom';
import { Brand, Icon } from '../components/Icon';
import { config, DEV_OTP } from '../config';
import { api, ApiError } from '../lib/api';
import { patientAuth } from '../lib/patientAuth';
import { enableTurnAlerts, pushSupport } from '../lib/push';
import { aheadOf, clock, expectedCallTime, hhmm, waitIfBookedNow } from '../lib/queue';
import type { PatientToken, PublicClinic, Snapshot } from '../lib/types';
import { useLiveQueue, useNow } from '../lib/useLiveQueue';

const store = {
  get(k: string) {
    try {
      return localStorage.getItem(k);
    } catch {
      return null;
    }
  },
  set(k: string, v: string) {
    try {
      localStorage.setItem(k, v);
    } catch {}
  },
};

export function PatientPage() {
  const { slug = '' } = useParams();
  const { clinic, snapshot, error, live, syncedAt } = useLiveQueue(slug);
  const [phone, setPhone] = useState<string | null | undefined>(undefined);
  const [me, setMe] = useState<PatientToken | null | undefined>(undefined);

  const loadMe = useCallback(async () => {
    const auth = patientAuth();
    const token = await auth.getToken();
    setPhone(await auth.phone());
    if (!token) {
      setMe(null);
      return;
    }
    try {
      const r = await api<{ token: PatientToken | null }>('GET', `/public/clinics/${slug}/tokens/me`, { token });
      setMe(r.token && r.token.status !== 'cancelled' ? r.token : null);
    } catch (e) {
      if ((e as ApiError).status === 401) {
        await auth.signOut();
        setPhone(null);
      }
      setMe(null);
    }
  }, [slug]);

  useEffect(() => {
    void loadMe();
  }, [loadMe]);

  // Re-read my token whenever the queue changes, so status flips (called in, no-show) show up.
  useEffect(() => {
    if (phone && snapshot) void loadMe();
  }, [snapshot?.updatedAt, snapshot?.servingNo, phone, loadMe]);

  useEffect(() => {
    const mine = me && snapshot ? (snapshot.servingNo === me.no ? 'serving' : me.status) : null;
    document.title =
      mine === 'serving' ? `Your turn now · Token ${me!.no} · Qlinik` : mine === 'waiting' ? `Token ${me!.no} · ${aheadOf(snapshot!, me!.no)} ahead · Qlinik` : 'Qlinik';
  }, [me, snapshot]);

  // The home page reads this to lead a returning patient back to today's token.
  useEffect(() => {
    if (me === undefined || !clinic || !snapshot) return;
    if (me && (me.status === 'waiting' || me.status === 'serving')) {
      store.set('qlinic.last', JSON.stringify({ slug, date: snapshot.date, no: me.no, doctor: clinic.doctorName }));
    } else if (store.get('qlinic.last')?.includes(`"slug":"${slug}"`)) {
      store.set('qlinic.last', 'null');
    }
  }, [me, clinic, snapshot, slug]);

  if (error?.status === 404) {
    return (
      <main className="patient">
        <TopBar />
        <span className="label">Error 404</span>
        <h1>Clinic not found</h1>
        <p className="muted">Check the link or scan the QR poster at the clinic again.</p>
        <Link className="btn lg self-start" to="/#find">Find your doctor <Icon name="arrowRight" /></Link>
      </main>
    );
  }
  if (!clinic || !snapshot || me === undefined || phone === undefined) {
    return (
      <main className="patient">
        <TopBar />
        {error ? (
          <div className="banner warn" role="alert">{error.message}</div>
        ) : (
          <div className="stack" aria-busy="true" aria-label="Loading the clinic">
            <div className="skel" style={{ height: 14, width: '40%' }} />
            <div className="skel" style={{ height: 30, width: '75%' }} />
            <div className="stats"><div className="skel" style={{ height: 78 }} /><div className="skel" style={{ height: 78 }} /></div>
            <div className="skel" style={{ height: 48 }} />
            <div className="skel" style={{ height: 48 }} />
          </div>
        )}
      </main>
    );
  }

  return (
    <main className="patient">
      <TopBar live={live} paused={snapshot.paused} staleSince={error ? syncedAt : 0} />
      {me ? (
        <TokenView clinic={clinic} snapshot={snapshot} me={me} slug={slug} onChange={loadMe} />
      ) : (
        <BookView clinic={clinic} snapshot={snapshot} slug={slug} phone={phone} onBooked={loadMe} />
      )}
    </main>
  );
}

function TopBar({ live, paused, staleSince = 0 }: { live?: boolean; paused?: boolean; staleSince?: number }) {
  return (
    <div className="p-top">
      <Brand />
      {/* Numbers that stopped moving must say so: a patient would otherwise wait at home on a dead page. */}
      {staleSince ? (
        <span className="live-dot offline" role="status">No connection · updated {clock(staleSince)}</span>
      ) : paused !== undefined && (
        <span className={`live-dot ${paused ? 'paused' : live || !config.wsUrl ? '' : 'offline'}`}>
          {paused ? 'Queue paused' : live || !config.wsUrl ? 'Live' : 'Reconnecting'}
        </span>
      )}
    </div>
  );
}

function ClinicHead({ clinic }: { clinic: PublicClinic }) {
  return (
    <div className="clinic-head">
      <span className="label">{clinic.sessionLabel}</span>
      <h1>{clinic.doctorName}</h1>
      <p className="muted small meta">
        {clinic.specialty} <span aria-hidden>·</span> <Icon name="pin" size={13} />{clinic.area}
      </p>
      <ClinicLinks clinic={clinic} />
    </div>
  );
}

/** How to reach the clinic: a map search for its address, and its desk phone. */
function ClinicLinks({ clinic }: { clinic: PublicClinic }) {
  if (!clinic.address && !clinic.phone) return null;
  return (
    <p className="clinic-links">
      {clinic.address && (
        <a href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${clinic.doctorName}, ${clinic.address}`)}`} target="_blank" rel="noreferrer">
          <Icon name="pin" size={14} />{clinic.address}
        </a>
      )}
      {clinic.phone && <a href={`tel:${clinic.phone.replace(/[^\d+]/g, '')}`}>Call {clinic.phone}</a>}
    </p>
  );
}

/** Lets the patient ask for a new code, but not before the first has had time to arrive. */
function Resend({ onResend }: { onResend: () => Promise<void> }) {
  const [sentAt, setSentAt] = useState(Date.now);
  const left = Math.ceil((sentAt + 30_000 - useNow(1000)) / 1000);
  if (left > 0) return <p className="hint">Didn’t get the SMS? You can ask for a new code in {left}s.</p>;
  return (
    <button type="button" className="link-btn" onClick={() => onResend().then(() => setSentAt(Date.now()))}>Send a new code</button>
  );
}

/**
 * Google and email sign-in. Both still end in a one-time phone verification, because the
 * API refuses a token without a phone_number claim and the clinic calls patients by
 * number. The gain is on later visits: signing back in costs no SMS.
 */
function SignInOptions(props: { signedIn: boolean; onSignedIn: () => Promise<void>; onError: (m: string) => void }) {
  const { signedIn, onSignedIn, onError } = props;
  const [emailMode, setEmailMode] = useState(false);
  const [creating, setCreating] = useState(false);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);

  if (signedIn) {
    return <p className="hint">Signed in. Verify your mobile number below — the clinic calls patients by number, so a token needs one.</p>;
  }

  const run = async (fn: () => Promise<void>) => {
    onError('');
    setBusy(true);
    try {
      await fn();
      await onSignedIn();
    } catch (e) {
      onError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const submitEmail = () =>
    run(() => (creating ? patientAuth().signUpWithEmail(email, password) : patientAuth().signInWithEmail(email, password)));

  return (
    <div className="stack">
      <button type="button" className="btn lg" disabled={busy} onClick={() => run(() => patientAuth().signInWithGoogle())}>
        Continue with Google
      </button>
      {emailMode ? (
        // Enter must not reach the outer form, which would start the OTP flow instead.
        <div className="stack" onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); void submitEmail(); } }}>
          <div className="field">
            <label htmlFor="email">Email</label>
            <input id="email" className="input" type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} />
          </div>
          <div className="field">
            <label htmlFor="password">Password</label>
            <input id="password" className="input" type="password" autoComplete={creating ? 'new-password' : 'current-password'} value={password} onChange={(e) => setPassword(e.target.value)} />
          </div>
          <button type="button" className="btn" disabled={busy} onClick={submitEmail}>{creating ? 'Create account' : 'Sign in'}</button>
          <button type="button" className="link-btn" onClick={() => setCreating(!creating)}>
            {creating ? 'I already have an account' : 'Create an account instead'}
          </button>
        </div>
      ) : (
        <button type="button" className="link-btn" onClick={() => setEmailMode(true)}>Use email instead</button>
      )}
      <p className="hint">Or just verify your mobile number below — that alone is enough.</p>
    </div>
  );
}

function BookView(props: { clinic: PublicClinic; snapshot: Snapshot; slug: string; phone: string | null; onBooked: () => Promise<void> }) {
  const { clinic, snapshot, slug, phone, onBooked } = props;
  const now = useNow();
  const [step, setStep] = useState<'details' | 'otp'>('details');
  const [noPhoneYet, setNoPhoneYet] = useState(false);
  const [name, setName] = useState('');
  const [digits, setDigits] = useState('');
  const [code, setCode] = useState('');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    void patientAuth().needsPhone().then(setNoPhoneYet);
  }, [phone]);

  const book = async () => {
    const token = await patientAuth().getToken();
    try {
      await api('POST', `/public/clinics/${slug}/tokens`, { token, body: { name } });
    } catch (e) {
      if ((e as ApiError).code !== 'duplicate_phone') throw e;
    }
    await onBooked();
  };

  const submitDetails = async (e: FormEvent) => {
    e.preventDefault();
    setErr('');
    if (name.trim().length < 2) return setErr('Enter the patient’s name.');
    if (phone) {
      setBusy(true);
      try {
        await book();
      } catch (e2) {
        setErr((e2 as Error).message);
      } finally {
        setBusy(false);
      }
      return;
    }
    const d = digits.replace(/\D/g, '');
    if (!/^[6-9]\d{9}$/.test(d)) return setErr('Enter a valid 10-digit mobile number.');
    setBusy(true);
    try {
      await patientAuth().sendOtp(`+91${d}`, 'recaptcha');
      setStep('otp');
    } catch (e2) {
      setErr((e2 as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const submitOtp = async (e: FormEvent) => {
    e.preventDefault();
    setErr('');
    if (!/^\d{6}$/.test(code)) return setErr('Enter the 6-digit code.');
    setBusy(true);
    try {
      await patientAuth().verifyOtp(code);
      await book();
    } catch (e2) {
      setErr((e2 as Error).message);
    } finally {
      setBusy(false);
    }
  };

  if (step === 'otp') {
    return (
      <form className="stack" onSubmit={submitOtp} noValidate>
        <div className="clinic-head">
          <span className="label">Verify your number</span>
          <h1>Enter the 6-digit code</h1>
          <p className="muted small">Sent by SMS to +91 {digits.slice(0, 5)} {digits.slice(5)}</p>
        </div>
        <div className="field">
          <label htmlFor="otp">Code</label>
          <input id="otp" className="input otp" inputMode="numeric" autoComplete="one-time-code" maxLength={6} value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, ''))} autoFocus />
        </div>
        {config.devAuth && <p className="hint">Local dev: the code is <span className="num">{DEV_OTP}</span></p>}
        <p className="err" role="alert">{err}</p>
        <button className="big-btn" disabled={busy} aria-busy={busy}>{busy ? <><span className="spinner" aria-hidden />Checking…</> : 'Verify and get token'}</button>
        <Resend
          onResend={async () => {
            setErr('');
            setCode('');
            try {
              await patientAuth().sendOtp(`+91${digits}`, 'recaptcha');
            } catch (e2) {
              setErr((e2 as Error).message);
            }
          }}
        />
        <button type="button" className="link-btn" onClick={() => { setStep('details'); setCode(''); setErr(''); }}>Change number</button>
        <div id="recaptcha" />
      </form>
    );
  }

  const closed = !snapshot.bookingOpen;
  const wait = waitIfBookedNow(snapshot, now);
  const full = snapshot.onlineLeft <= 0;
  return (
    <form className="stack" onSubmit={submitDetails} noValidate>
      <ClinicHead clinic={clinic} />
      <div className="stats">
        <div className="stat"><span className="s">Now serving</span><span className="v"><span key={snapshot.servingNo ?? 'none'} className="tick">{snapshot.servingNo ?? '—'}</span></span></div>
        <div className="stat"><span className="s">Wait if you book now</span><span className="v">{wait > 0 ? <>~{wait}<small> min</small></> : 'No wait'}</span></div>
      </div>
      {closed ? (
        <div className="banner info"><Icon name="clock" />Online booking opens at {hhmm(clinic.bookingOpensAt)} and closes at {hhmm(clinic.bookingClosesAt)}. You can still get a walk-in token at the clinic.</div>
      ) : full ? (
        <div className="banner warn"><Icon name="users" />Online tokens are full today. Please get a walk-in token at the clinic.</div>
      ) : (
        <p className="hint">{snapshot.onlineLeft} of {clinic.onlineCap} online tokens left today.</p>
      )}
      <div className="field">
        <label htmlFor="name">Patient name</label>
        <input id="name" className="input" autoComplete="name" placeholder="e.g. Aasim Nizam" value={name} onChange={(e) => setName(e.target.value)} maxLength={60} />
      </div>
      {phone ? (
        <p className="hint">
          Booking as {phone.replace(/^\+91(\d{5})(\d{5})$/, '+91 $1 $2')}.{' '}
          <button type="button" className="link-btn inline" onClick={async () => { await patientAuth().signOut(); await onBooked(); }}>Use another number</button>
        </p>
      ) : (
        <>
        <SignInOptions
          signedIn={noPhoneYet}
          onSignedIn={async () => setNoPhoneYet(await patientAuth().needsPhone())}
          onError={setErr}
        />
        <div className="field">
          <label htmlFor="phone">Mobile number</label>
          <div className="phone-row">
            <span className="cc num">+91</span>
            <input id="phone" className="input num" inputMode="numeric" autoComplete="tel-national" maxLength={10} placeholder="10-digit number" value={digits} onChange={(e) => setDigits(e.target.value.replace(/\D/g, ''))} />
          </div>
        </div>
        </>
      )}
      <p className="err" role="alert">{err}</p>
      <button className="big-btn" disabled={busy || closed || full} aria-busy={busy}>
        {busy ? <><span className="spinner" aria-hidden />Please wait…</> : <>{phone ? 'Get my token' : 'Send OTP'}<Icon name="arrowRight" /></>}
      </button>
      <div id="recaptcha" />
      <p className="hint">One token per mobile number per day. Your number is used only for this visit.</p>
    </form>
  );
}

function TokenView(props: { clinic: PublicClinic; snapshot: Snapshot; me: PatientToken; slug: string; onChange: () => Promise<void> }) {
  const { clinic, snapshot, me, slug, onChange } = props;
  const now = useNow(20_000);
  const [travel, setTravel] = useState(() => Number(store.get('qlinic.travel') ?? 15));
  const [confirmCancel, setConfirmCancel] = useState(false);
  const [alertErr, setAlertErr] = useState('');
  const [busy, setBusy] = useState(false);
  const support = pushSupport();

  const status = me.status === 'waiting' && snapshot.servingNo === me.no ? 'serving' : me.status;
  const waiting = status === 'waiting';
  const ahead = aheadOf(snapshot, me.no);
  const eta = expectedCallTime(snapshot, me.no, now);
  const leaveBy = eta - travel * 60_000;

  const startKey = `qlinic.start.${snapshot.date}.${me.no}`;
  const startAhead = Number(store.get(startKey) ?? 0);
  useEffect(() => {
    if (waiting && !store.get(startKey)) store.set(startKey, String(Math.max(ahead, 1)));
  }, [waiting, startKey, ahead]);
  const pct = waiting ? Math.round(((Math.max(startAhead, ahead, 1) - ahead) / Math.max(startAhead, ahead, 1)) * 100) : 100;

  // The one moment the whole product exists for: make the phone itself say so.
  useEffect(() => {
    if (status === 'serving') navigator.vibrate?.([300, 120, 300]);
  }, [status]);

  // Keys remount the pill so each change of state animates in.
  let pill = <span key="wait" className="pill wait">Waiting</span>;
  let banner: JSX.Element | null = null;
  if (status === 'serving') {
    pill = <span key="turn" className="pill turn">Your turn</span>;
    banner = <div className="banner ok" role="status"><Icon name="arrowRight" />Please go to {clinic.room} now.</div>;
  } else if (status === 'done') {
    pill = <span key="done" className="pill done">Visit done</span>;
    banner = <div className="banner ok">Thank you for visiting. Get well soon.</div>;
  } else if (status === 'noshow') {
    pill = <span key="bad" className="pill bad">Missed</span>;
    banner = <div className="banner warn">Your turn was missed. Tell the reception when you arrive. They can put you back in the queue as the next patient.</div>;
  } else if (snapshot.paused) {
    banner = <div className="banner warn">The doctor’s queue is paused for now. Your place is kept.</div>;
  } else if (ahead <= clinic.alertAhead) {
    pill = <span key="near" className="pill near">{ahead === 0 ? 'You’re next' : 'Almost your turn'}</span>;
    banner = (
      <div className="banner warn" role="status">
        <Icon name="bell" />{ahead === 0 ? 'You’re next. Please be at the clinic now.' : `Only ${ahead} ahead. Leave now if you’re not at the clinic.`}
      </div>
    );
  }

  const toggleAlerts = async () => {
    setAlertErr('');
    setBusy(true);
    try {
      if (me.alertsOn) {
        await api('DELETE', `/public/clinics/${slug}/tokens/me/push`, { token: await patientAuth().getToken() });
        const reg = await navigator.serviceWorker?.getRegistration();
        await (await reg?.pushManager.getSubscription())?.unsubscribe();
      } else {
        const token = await patientAuth().getToken();
        if (!token) throw new Error('Sign in again to turn on alerts.');
        await enableTurnAlerts(slug, token);
      }
      await onChange();
    } catch (e) {
      setAlertErr((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const cancel = async () => {
    setBusy(true);
    try {
      const token = await patientAuth().getToken();
      await api('POST', `/public/clinics/${slug}/tokens/me/cancel`, { token });
      await onChange();
    } catch (e) {
      setAlertErr((e as Error).message);
    } finally {
      setBusy(false);
      setConfirmCancel(false);
    }
  };

  return (
    <div className="stack">
      <span className="label">{clinic.doctorName} · {clinic.area}</span>
      <div className={`ticket ${status === 'serving' ? 'turn' : ''}`}>
        <div className="ticket-top">
          <div>
            <span className="label">Your token</span>
            <div className="token-no">{me.no}</div>
          </div>
          {pill}
        </div>
        <div className="perf" />
        <div className="stats">
          <div className="stat"><span className="s">Now serving</span><span className="v"><span key={snapshot.servingNo ?? 'none'} className="tick">{snapshot.servingNo ?? '—'}</span></span></div>
          <div className="stat"><span className="s">Ahead of you</span><span className="v"><span key={waiting ? ahead : 'none'} className="tick">{waiting ? ahead : '—'}</span></span></div>
        </div>
        {waiting && (
          <>
            <div className="progress" role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100} aria-label="Queue progress"><i style={{ transform: `scaleX(${pct / 100})` }} /></div>
            <div className="eta">
              <div><span className="label">Expected around</span><span className="v">{clock(eta)}</span></div>
              <div><span className="label">Leave home by</span><span className="v">{leaveBy <= now ? 'Now' : clock(leaveBy)}</span></div>
            </div>
            <div className="field">
              <label htmlFor="travel">Travel time to the clinic</label>
              <select id="travel" className="input" value={travel} onChange={(e) => { setTravel(Number(e.target.value)); store.set('qlinic.travel', e.target.value); }}>
                {[5, 10, 15, 20, 30, 45, 60].map((m) => <option key={m} value={m}>{m} minutes</option>)}
              </select>
            </div>
          </>
        )}
      </div>
      {banner}
      {(waiting || status === 'serving') && <ClinicLinks clinic={clinic} />}
      {status === 'done' && <Link className="btn lg self-start" to="/#find">Find another doctor <Icon name="arrowRight" /></Link>}
      {waiting && (
        <>
          {support === 'supported' ? (
            <div className="alert-box">
              <span className="ab-ic"><Icon name="bell" size={18} /></span>
              <p>Turn alerts<small>{me.alertsOn ? `On · we’ll notify you when ${clinic.alertAhead} patients are ahead` : 'Get a notification before your turn'}</small></p>
              <button className="switch" role="switch" aria-checked={me.alertsOn} aria-label="Turn alerts" onClick={toggleAlerts} disabled={busy} />
            </div>
          ) : support === 'ios-install' ? (
            <div className="banner info">To get alerts on iPhone, tap Share → Add to Home Screen, then open Qlinik from your Home Screen.</div>
          ) : (
            <p className="hint">Alerts aren’t available in this browser. Keep this page open; it updates by itself.</p>
          )}
          <p className="err" role="alert">{alertErr}</p>
          {confirmCancel ? (
            <div className="confirm">
              <p>Cancel token {me.no}? Someone else can take your place.</p>
              <div className="row">
                <button className="btn danger lg" onClick={cancel} disabled={busy}>Cancel token</button>
                <button className="btn lg" onClick={() => setConfirmCancel(false)}>Keep it</button>
              </div>
            </div>
          ) : (
            <button className="link-btn quiet" onClick={() => setConfirmCancel(true)}>Cancel my token</button>
          )}
        </>
      )}
      <p className="hint">Booked as {me.name}. This page updates by itself.</p>
    </div>
  );
}
