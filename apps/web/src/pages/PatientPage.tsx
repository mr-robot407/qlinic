import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { Link, useParams } from 'react-router-dom';
import { config, DEV_OTP } from '../config';
import { api, ApiError } from '../lib/api';
import { patientAuth } from '../lib/patientAuth';
import { enableTurnAlerts, pushSupport } from '../lib/push';
import { aheadOf, clock, expectedCallTime, waitIfBookedNow } from '../lib/queue';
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
  const { clinic, snapshot, error, live } = useLiveQueue(slug);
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
    document.title = me && snapshot && me.status === 'waiting' ? `Token ${me.no} · ${aheadOf(snapshot, me.no)} ahead · Qlinic` : 'Qlinic';
  }, [me, snapshot]);

  if (error?.status === 404) {
    return (
      <main className="patient">
        <TopBar />
        <h1>Clinic not found</h1>
        <p className="muted">Check the link or scan the QR poster at the clinic again.</p>
      </main>
    );
  }
  if (!clinic || !snapshot || me === undefined || phone === undefined) {
    return (
      <main className="patient">
        <TopBar />
        <p className="muted">{error ? error.message : 'Loading the clinic…'}</p>
      </main>
    );
  }

  return (
    <main className="patient">
      <TopBar live={live} paused={snapshot.paused} />
      {me ? (
        <TokenView clinic={clinic} snapshot={snapshot} me={me} slug={slug} onChange={loadMe} />
      ) : (
        <BookView clinic={clinic} snapshot={snapshot} slug={slug} phone={phone} onBooked={loadMe} />
      )}
    </main>
  );
}

function TopBar({ live, paused }: { live?: boolean; paused?: boolean }) {
  return (
    <div className="p-top">
      <Link to="/" className="brand">
        <span className="mark" aria-hidden>Q</span>Qlinic
      </Link>
      {paused !== undefined && (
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
      <p className="muted small">
        {clinic.specialty} · {clinic.area}
      </p>
    </div>
  );
}

function BookView(props: { clinic: PublicClinic; snapshot: Snapshot; slug: string; phone: string | null; onBooked: () => Promise<void> }) {
  const { clinic, snapshot, slug, phone, onBooked } = props;
  const now = useNow();
  const [step, setStep] = useState<'details' | 'otp'>('details');
  const [name, setName] = useState('');
  const [digits, setDigits] = useState('');
  const [code, setCode] = useState('');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);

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
        <button className="big-btn" disabled={busy}>{busy ? 'Checking…' : 'Verify and get token'}</button>
        <button type="button" className="link-btn" onClick={() => { setStep('details'); setCode(''); setErr(''); }}>Change number</button>
      </form>
    );
  }

  const closed = !snapshot.bookingOpen;
  const full = snapshot.onlineLeft <= 0;
  return (
    <form className="stack" onSubmit={submitDetails} noValidate>
      <ClinicHead clinic={clinic} />
      <div className="stats">
        <div className="stat"><span className="s">Now serving</span><span className="v">{snapshot.servingNo ?? '—'}</span></div>
        <div className="stat"><span className="s">Wait if you book now</span><span className="v">~{waitIfBookedNow(snapshot, now)}<small> min</small></span></div>
      </div>
      {closed ? (
        <div className="banner info">Online booking opens at {clinic.bookingOpensAt} and closes at {clinic.bookingClosesAt}. You can still get a walk-in token at the clinic.</div>
      ) : full ? (
        <div className="banner warn">Online tokens are full today. Please get a walk-in token at the clinic.</div>
      ) : (
        <p className="hint">{snapshot.onlineLeft} of {clinic.onlineCap} online tokens left today.</p>
      )}
      <div className="field">
        <label htmlFor="name">Patient name</label>
        <input id="name" className="input" autoComplete="name" placeholder="e.g. Aasim Nizam" value={name} onChange={(e) => setName(e.target.value)} maxLength={60} />
      </div>
      {phone ? (
        <p className="hint">
          Booking as {phone}.{' '}
          <button type="button" className="link-btn" onClick={async () => { await patientAuth().signOut(); await onBooked(); }}>Use another number</button>
        </p>
      ) : (
        <div className="field">
          <label htmlFor="phone">Mobile number</label>
          <div className="phone-row">
            <span className="cc num">+91</span>
            <input id="phone" className="input num" inputMode="numeric" autoComplete="tel-national" maxLength={10} placeholder="10-digit number" value={digits} onChange={(e) => setDigits(e.target.value.replace(/\D/g, ''))} />
          </div>
        </div>
      )}
      <p className="err" role="alert">{err}</p>
      <button className="big-btn" disabled={busy || closed || full}>{busy ? 'Please wait…' : phone ? 'Get my token' : 'Send OTP'}</button>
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

  let pill = <span className="pill wait">Waiting</span>;
  let banner: JSX.Element | null = null;
  if (status === 'serving') {
    pill = <span className="pill turn">Your turn</span>;
    banner = <div className="banner ok">Please go to {clinic.room} now.</div>;
  } else if (status === 'done') {
    pill = <span className="pill done">Visit done</span>;
    banner = <div className="banner ok">Thank you for visiting. Get well soon.</div>;
  } else if (status === 'noshow') {
    pill = <span className="pill bad">Missed</span>;
    banner = <div className="banner warn">Your turn was missed. Tell the reception when you arrive and they’ll add you again.</div>;
  } else if (snapshot.paused) {
    banner = <div className="banner warn">The doctor’s queue is paused for now. Your place is kept.</div>;
  } else if (ahead <= clinic.alertAhead) {
    pill = <span className="pill near">Almost your turn</span>;
    banner = <div className="banner warn">Only {ahead} ahead. Leave now if you’re not at the clinic.</div>;
  }

  const toggleAlerts = async () => {
    setAlertErr('');
    setBusy(true);
    try {
      if (me.alertsOn) {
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
      <div className="ticket">
        <div className="ticket-top">
          <div>
            <span className="label">Your token</span>
            <div className="token-no">{me.no}</div>
          </div>
          {pill}
        </div>
        <div className="perf" />
        <div className="stats">
          <div className="stat"><span className="s">Now serving</span><span className="v">{snapshot.servingNo ?? '—'}</span></div>
          <div className="stat"><span className="s">Ahead of you</span><span className="v">{waiting ? ahead : '—'}</span></div>
        </div>
        {waiting && (
          <>
            <div className="progress" role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100} aria-label="Queue progress"><i style={{ width: `${pct}%` }} /></div>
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
      {waiting && (
        <>
          {support === 'supported' ? (
            <div className="alert-box">
              <p>Turn alerts<small>{me.alertsOn ? `On · we’ll notify you when ${clinic.alertAhead} patients are ahead` : 'Get a notification before your turn'}</small></p>
              <button className="switch" role="switch" aria-checked={me.alertsOn} aria-label="Turn alerts" onClick={toggleAlerts} disabled={busy} />
            </div>
          ) : support === 'ios-install' ? (
            <div className="banner info">To get alerts on iPhone, tap Share → Add to Home Screen, then open Qlinic from your Home Screen.</div>
          ) : (
            <p className="hint">Alerts aren’t available in this browser. Keep this page open; it updates by itself.</p>
          )}
          <p className="err" role="alert">{alertErr}</p>
          {confirmCancel ? (
            <div className="confirm">
              <p>Cancel token {me.no}? Someone else can take your place.</p>
              <div className="row">
                <button className="btn danger" onClick={cancel} disabled={busy}>Cancel token</button>
                <button className="btn" onClick={() => setConfirmCancel(false)}>Keep it</button>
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
