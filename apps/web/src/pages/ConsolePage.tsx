import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { config } from '../config';
import { api, ApiError } from '../lib/api';
import { clock } from '../lib/queue';
import { staffAuth } from '../lib/staffAuth';
import type { StaffQueue, StaffToken } from '../lib/types';
import { useLiveQueue, useNow } from '../lib/useLiveQueue';

export function ConsolePage() {
  const [signedIn, setSignedIn] = useState(() => Boolean(staffAuth.current()));
  return signedIn ? <Console onSignOut={() => { staffAuth.signOut(); setSignedIn(false); }} /> : <SignIn onDone={() => setSignedIn(true)} />;
}

function SignIn({ onDone }: { onDone: () => void }) {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setErr('');
    setBusy(true);
    try {
      await staffAuth.signIn(email, password);
      onDone();
    } catch (e2) {
      setErr((e2 as Error).message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <main className="auth-card">
      <Link to="/" className="brand"><span className="mark" aria-hidden>Q</span>Qlinic</Link>
      <div className="clinic-head">
        <span className="label">Clinic console</span>
        <h1>Sign in to run your queue</h1>
      </div>
      <form className="stack" onSubmit={submit} noValidate>
        <div className="field">
          <label htmlFor="email">Email</label>
          <input id="email" className="input" type="email" autoComplete="username" value={email} onChange={(e) => setEmail(e.target.value)} />
        </div>
        <div className="field">
          <label htmlFor="password">Password</label>
          <input id="password" className="input" type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} />
        </div>
        {config.devAuth && <p className="hint">Local dev: any email, password <span className="num">demo-clinic</span></p>}
        <p className="err" role="alert">{err}</p>
        <button className="big-btn" disabled={busy}>{busy ? 'Signing in…' : 'Sign in'}</button>
      </form>
    </main>
  );
}

function Console({ onSignOut }: { onSignOut: () => void }) {
  const [q, setQ] = useState<StaffQueue | null>(null);
  const [err, setErr] = useState('');
  const [toast, setToast] = useState('');
  const [busy, setBusy] = useState(false);
  const [walkin, setWalkin] = useState('');
  const walkinRef = useRef<HTMLInputElement>(null);
  const now = useNow(30_000);

  const call = useCallback(
    async <T,>(method: string, path: string, body?: unknown): Promise<T | null> => {
      const token = await staffAuth.token();
      if (!token) {
        onSignOut();
        return null;
      }
      try {
        const r = await api<T>(method, path, { token, body });
        setErr('');
        return r;
      } catch (e) {
        const ae = e as ApiError;
        if (ae.status === 401) onSignOut();
        else setErr(ae.message);
        return null;
      }
    },
    [onSignOut],
  );

  const load = useCallback(async () => {
    const r = await call<StaffQueue>('GET', '/clinic/queue');
    if (r) setQ(r);
  }, [call]);

  useEffect(() => {
    void load();
  }, [load]);

  // Live updates: the same channel patients use; any change triggers a reload of the full list.
  const live = useLiveQueue(q?.clinic.slug ?? '');
  useEffect(() => {
    if (q && live.snapshot && live.snapshot.updatedAt !== q.snapshot.updatedAt) void load();
  }, [live.snapshot?.updatedAt]); // eslint-disable-line react-hooks/exhaustive-deps

  const act = async (method: string, path: string, body?: unknown, done?: (r: StaffQueue) => void) => {
    setBusy(true);
    const r = await call<StaffQueue>(method, path, body);
    if (r) {
      setQ(r);
      done?.(r);
    }
    setBusy(false);
  };

  const serving = q?.tokens.find((t) => t.status === 'serving');
  const waiting = q?.tokens.filter((t) => t.status === 'waiting') ?? [];
  const canNext = Boolean(q && !q.session.paused && (serving || waiting.length) && !busy);

  const next = () => canNext && act('POST', '/clinic/queue/next', undefined, () => setToast(''));
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement).tagName;
      if ((e.key === 'n' || e.key === 'N') && !['INPUT', 'SELECT', 'TEXTAREA'].includes(tag) && !e.metaKey && !e.ctrlKey) {
        e.preventDefault();
        void next();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  if (!q) {
    return (
      <main className="console-page">
        <p className="muted">{err || 'Loading your queue…'}</p>
        {err && <button className="btn" onClick={onSignOut}>Sign out</button>}
      </main>
    );
  }

  const past = q.tokens.filter((t) => ['done', 'noshow', 'cancelled'].includes(t.status)).slice(-3);
  const rows: { t: StaffToken; kind: 'past' | 'now' | 'wait' }[] = [
    ...past.map((t) => ({ t, kind: 'past' as const })),
    ...(serving ? [{ t: serving, kind: 'now' as const }] : []),
    ...waiting.map((t) => ({ t, kind: 'wait' as const })),
  ];
  const statusText: Record<string, string> = { done: 'Seen', noshow: 'No-show', cancelled: 'Cancelled by patient' };
  const onlineWaiting = waiting.filter((t) => t.src === 'online').length;
  const patientUrl = `${window.location.origin}/c/${q.clinic.slug}`;

  return (
    <main className="console-page">
      <div className="c-top">
        <Link to="/" className="brand"><span className="mark" aria-hidden>Q</span>Qlinic</Link>
        <div className="row">
          <span className="hint">Press <span className="kbd">N</span> for next patient</span>
          <a className="btn" href={`/tv/${q.clinic.slug}`} target="_blank" rel="noreferrer">Open waiting-room screen</a>
          <button className="btn" onClick={onSignOut}>Sign out</button>
        </div>
      </div>

      <section className="console" aria-label="Clinic console">
        <header className="c-head">
          <div>
            <h1>{q.clinic.doctorName}</h1>
            <p className="muted small">{q.clinic.sessionLabel} · {q.clinic.room}</p>
          </div>
          <div className="row">
            <span className={`live-dot ${q.session.paused ? 'paused' : live.live || !config.wsUrl ? '' : 'offline'}`}>
              {q.session.paused ? 'Paused' : 'Live'}
            </span>
            <span className="num" style={{ fontWeight: 600, fontSize: 18 }}>{clock(now)}</span>
          </div>
        </header>

        <div className="c-grid">
          <div className="c-main">
            <div className="serving">
              <div className="big" aria-label="Now serving">{serving?.no ?? '—'}</div>
              <div className="who">
                <span className="label">Now serving</span>
                <b>{serving ? serving.name : 'No one with the doctor'}</b>
                <span className="muted small">
                  {serving ? `${serving.src === 'online' ? 'Booked online' : 'Walk-in'} · ` : ''}
                  {waiting.length} waiting
                </span>
                <div className="row" style={{ marginTop: 8 }}>
                  <button className="btn primary" onClick={next} disabled={!canNext}>Call next<span className="kbd">N</span></button>
                  <button className="btn" onClick={() => act('POST', '/clinic/queue/no-show')} disabled={!serving || q.session.paused || busy}>Mark no-show</button>
                  <button className="btn" aria-pressed={q.session.paused} onClick={() => act('POST', '/clinic/queue/pause', { paused: !q.session.paused })} disabled={busy}>
                    {q.session.paused ? 'Resume queue' : 'Pause queue'}
                  </button>
                </div>
              </div>
            </div>
            {err && <div className="banner warn" role="alert">{err}</div>}

            <div>
              <span className="label">Add walk-in patient</span>
              <form
                className="walkin-form"
                noValidate
                onSubmit={(e) => {
                  e.preventDefault();
                  void act('POST', '/clinic/walk-ins', { name: walkin }, (r) => {
                    setToast(r.issued ? `Token ${r.issued.no} issued to ${r.issued.name}` : '');
                    setWalkin('');
                    walkinRef.current?.focus();
                  });
                }}
              >
                <label htmlFor="walkin" hidden>Walk-in patient name</label>
                <input id="walkin" ref={walkinRef} className="input" placeholder="Patient name" value={walkin} onChange={(e) => setWalkin(e.target.value)} maxLength={60} />
                <button className="btn primary" disabled={busy || walkin.trim().length < 2}>Issue token {q.session.lastNo + 1}</button>
              </form>
              <p className="toast" role="status">{toast}</p>
            </div>

            <div>
              <div className="row" style={{ justifyContent: 'space-between', marginBottom: 8 }}>
                <span className="label">Today’s queue</span>
                <span className="hint">Expected times update after every patient</span>
              </div>
              <div className="q-wrap">
                <table>
                  <thead>
                    <tr><th>Token</th><th>Patient</th><th>Source</th><th>Status</th></tr>
                  </thead>
                  <tbody>
                    {rows.length === 0 && (
                      <tr><td colSpan={4} className="muted">No patients yet today. Add a walk-in, or share the booking link: {patientUrl}</td></tr>
                    )}
                    {rows.map(({ t, kind }) => (
                      <tr key={t.no} className={kind === 'past' ? 'past' : kind === 'now' ? 'now' : ''}>
                        <td className="t">{t.no}</td>
                        <td>{t.name}{t.phoneLast4 && <span className="hint"> · ••{t.phoneLast4}</span>}</td>
                        <td><span className={`src ${t.src}`}>{t.src === 'online' ? 'Online' : 'Walk-in'}</span></td>
                        <td className={kind === 'wait' ? 'num' : ''}>
                          {kind === 'now' ? <b style={{ color: 'var(--ok)' }}>With doctor</b> : kind === 'past' ? statusText[t.status] : t.expectedAt ? `≈ ${clock(t.expectedAt)}` : 'Waiting'}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </div>

          <aside className="c-side">
            <div className="kpis">
              <div className="kpi"><span className="s">Seen today</span><span className="v">{q.session.seen}</span></div>
              <div className="kpi"><span className="s">Waiting</span><span className="v">{waiting.length}</span></div>
              <div className="kpi"><span className="s">Avg per patient</span><span className="v">{q.snapshot.avgMinutes}<small> min</small></span></div>
              <div className="kpi">
                <span className="s">Online tokens</span>
                <span className="v">{q.session.onlineUsed}<small>/{q.clinic.onlineCap}</small></span>
                <div className="meter"><i style={{ width: `${Math.min(100, Math.round((q.session.onlineUsed / Math.max(q.clinic.onlineCap, 1)) * 100))}%` }} /></div>
              </div>
            </div>

            <div className="stack" style={{ gap: 10 }}>
              <span className="label">Patient booking link</span>
              <p className="num small" style={{ wordBreak: 'break-all' }}>{patientUrl}</p>
              <p className="hint">Print this as a QR poster for the waiting room and the clinic door.</p>
            </div>

            <div className="stack" style={{ gap: 10 }}>
              <span className="label">Clinic settings</span>
              <div className="set-row">
                <label htmlFor="avg">Default time per patient</label>
                <select id="avg" value={q.clinic.avgMinutes} onChange={(e) => act('PATCH', '/clinic/settings', { avgMinutes: Number(e.target.value) })}>
                  {[3, 4, 5, 6, 8, 10, 12, 15, 20].map((m) => <option key={m} value={m}>{m} min</option>)}
                </select>
              </div>
              <div className="set-row">
                <label htmlFor="cap">Online tokens per day</label>
                <select id="cap" value={q.clinic.onlineCap} onChange={(e) => act('PATCH', '/clinic/settings', { onlineCap: Number(e.target.value) })}>
                  {[...new Set([0, 10, 15, 20, 25, 30, 40, 50, q.clinic.onlineCap])].sort((a, b) => a - b).map((m) => <option key={m} value={m}>{m}</option>)}
                </select>
              </div>
              <p className="hint">
                {onlineWaiting} online and {waiting.length - onlineWaiting} walk-in patients are waiting. After three timed consultations, expected times use today’s real pace.
              </p>
            </div>
          </aside>
        </div>
      </section>
    </main>
  );
}
