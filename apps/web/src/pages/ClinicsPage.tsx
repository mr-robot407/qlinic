import { useEffect, useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { Icon } from '../components/Icon';
import { api, ApiError } from '../lib/api';
import { Features, Footer, Hero, Nav, Steps, useTop, type Item } from './HomePage';

const clinicFeatures: Item[] = [
  { icon: 'users', title: 'One screen for reception', body: <>Call the next patient with <span className="kbd">N</span>. Walk-ins, no-shows and pauses are one click each.</> },
  { icon: 'monitor', title: 'Waiting-room display', body: 'Any TV or tablet shows the token being served and who’s next, readable from across the room.' },
  { icon: 'clock', title: 'A live queue on every phone', body: 'Patients see who’s inside, how many are ahead and roughly when they’ll be called. Times use today’s real pace once three consultations are timed.' },
  { icon: 'bell', title: 'Leave-now alerts', body: 'One push a few patients before their turn, and another when it’s time to walk in. No app to install.' },
  { icon: 'shield', title: 'Private by default', body: 'Public screens show token numbers only. We never store medical records.' },
];

const clinicSteps = [
  { title: 'Scan', body: 'Patients scan the QR poster at the clinic or open its link.' },
  { title: 'Book', body: 'They verify their mobile number and get a token in seconds.' },
  { title: 'Track', body: 'The token page updates live and shows when to leave home.' },
  { title: 'Arrive', body: 'An alert lands a few patients early. Walk-ins still get tokens at the desk.' },
];

/** `/clinics`: the pitch to doctors and receptionists. */
export default function ClinicsPage() {
  useTop('Qlinik for clinics · A calmer waiting room');
  return (
    <>
      <Nav>
        <a className="text-link hide-sm" href="#features">Features</a>
        <a className="text-link hide-sm" href="#how">How it works</a>
        <Link className="text-link hide-sm" to="/console">Clinic sign-in</Link>
        <a className="btn primary" href="#contact">Set up your clinic</a>
      </Nav>
      <main className="home" id="main">
        <Hero
          title="Your patients wait at home, not on your bench"
          lede="Patients book a token from their phone, watch the queue move and get an alert when it’s time to leave. Your receptionist runs the line from one screen."
          visual={<ConsoleShot />}
        >
          <a className="btn primary lg" href="#contact">Set up your clinic <Icon name="arrowRight" /></a>
          <a className="btn lg" href="#how">See how it works</a>
        </Hero>
        <Features title="Built for one doctor, one receptionist and a full waiting room" items={clinicFeatures} />
        <Steps title="From QR poster to “you’re next” in four steps" items={clinicSteps} />
        <Contact />
        <Footer />
      </main>
    </>
  );
}

/** The reception console as clinics see it. Calls the next patient once, a moment after load. */
function ConsoleShot() {
  const [no, setNo] = useState(18);
  useEffect(() => {
    const id = setTimeout(() => setNo(19), 1800);
    return () => clearTimeout(id);
  }, []);
  const queue = [
    { no: 19, name: 'Zainab R.', src: 'Online' },
    { no: 20, name: 'Irfan M.', src: 'Walk-in' },
    { no: 21, name: 'Saima L.', src: 'Online' },
    { no: 22, name: 'Tariq D.', src: 'Online' },
  ].filter((q) => q.no > no);
  return (
    <div className="shot" role="img" aria-label={`The Qlinik reception console: now serving token ${no}, ${queue.length} waiting, with a Call next button`}>
      <div className="shot-bar" aria-hidden>
        <span>Evening OPD · Room 2</span>
        <span className="live-dot">Live</span>
      </div>
      <div className="shot-body" aria-hidden>
        <div className="shot-serving">
          <span className="shot-no"><span key={no} className="tick">{no}</span></span>
          <span className="shot-who">
            <span className="label">Now serving</span>
            <b>{no === 18 ? 'Mehvish B.' : 'Zainab R.'}</b>
          </span>
        </div>
        <div className="shot-actions">
          <span className={no === 18 ? 'btn primary pressing' : 'btn primary'}>Call next<span className="kbd">N</span></span>
          <span className="btn"><Icon name="userX" />No-show</span>
        </div>
        <ol className="shot-queue">
          {queue.map((q) => (
            <li key={q.no}>
              <span className="num">{q.no}</span>
              <span>{q.name}</span>
              <span className="muted">{q.src}</span>
            </li>
          ))}
        </ol>
      </div>
      <div className="shot-kpis" aria-hidden>
        <span><b className="num">{no - 1}</b> seen</span>
        <span><b className="num">{queue.length}</b> waiting</span>
        <span><b className="num">6</b> min avg</span>
      </div>
    </div>
  );
}

type Field = 'name' | 'clinic' | 'phone' | 'area' | 'message';

function check(f: Record<Field, string>): Partial<Record<Field, string>> {
  const e: Partial<Record<Field, string>> = {};
  if (f.name.trim().length < 2) e.name = 'Enter your name';
  if (f.clinic.trim().length < 2) e.clinic = 'Enter the clinic or doctor’s name';
  if (!/^[6-9]\d{9}$/.test(f.phone.replace(/[\s-]/g, '').replace(/^(\+91|0)/, ''))) e.phone = 'Enter a 10-digit mobile number';
  return e;
}

/** "Set up your clinic": stores a lead through POST /public/leads, then confirms. */
function Contact() {
  const [f, setF] = useState<Record<Field, string>>({ name: '', clinic: '', phone: '', area: '', message: '' });
  const [errs, setErrs] = useState<Partial<Record<Field, string>>>({});
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState(false);
  const [fail, setFail] = useState('');
  const set = (k: Field) => (e: { target: { value: string } }) => setF((p) => ({ ...p, [k]: e.target.value }));

  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const found = check(f);
    setErrs(found);
    setFail('');
    const first = Object.keys(found)[0];
    if (first) return document.getElementById(`lead-${first}`)?.focus();
    setBusy(true);
    try {
      const website = (new FormData(e.currentTarget).get('website') as string) ?? '';
      await api('POST', '/public/leads', { body: { ...f, website } });
      setSent(true);
    } catch (err) {
      const field = err instanceof ApiError ? (err.details.field as Field | undefined) : undefined;
      if (field) setErrs({ [field]: (err as ApiError).message });
      else setFail(err instanceof ApiError ? err.message : 'Something went wrong. Try again.');
    } finally {
      setBusy(false);
    }
  }

  const input = (k: Field, label: string, props: Record<string, unknown> = {}) => (
    <div className="field">
      <label htmlFor={`lead-${k}`}>{label}</label>
      <input
        id={`lead-${k}`}
        className="input"
        value={f[k]}
        onChange={set(k)}
        aria-invalid={!!errs[k]}
        aria-describedby={errs[k] ? `lead-${k}-err` : undefined}
        {...props}
      />
      {errs[k] && <p className="err" id={`lead-${k}-err`}>{errs[k]}</p>}
    </div>
  );

  return (
    <section id="contact" className="contact">
      <div className="contact-copy">
        <h2>Give your waiting room its time back</h2>
        <p>Free for the first month. We set Qlinik up at your clinic and train your receptionist. Leave your number and we’ll call to arrange a visit.</p>
        <div className="contact-links">
          <a className="text-link" href="https://wa.me/919906128524"><Icon name="phone" />WhatsApp</a>
          <a className="text-link" href="mailto:hello@qlinik.in"><Icon name="mail" />hello@qlinik.in</a>
        </div>
      </div>

      {sent ? (
        <div className="contact-done" role="status">
          <span className="ab-ic"><Icon name="check" /></span>
          <h3>Thanks, {f.name.trim().split(' ')[0]}</h3>
          <p>We’ll call you on {f.phone.trim()} to arrange a visit to {f.clinic.trim()}.</p>
        </div>
      ) : (
        <form className="contact-form" onSubmit={submit} noValidate>
          {input('name', 'Your name', { autoComplete: 'name' })}
          {input('clinic', 'Clinic or doctor', { autoComplete: 'organization', placeholder: 'Dr. Wani’s Child Clinic' })}
          <div className="contact-row">
            {input('phone', 'Mobile number', { type: 'tel', inputMode: 'tel', autoComplete: 'tel', placeholder: '98765 43210' })}
            {input('area', 'Area (optional)', { placeholder: 'Karan Nagar' })}
          </div>
          <div className="field">
            <label htmlFor="lead-message">Anything we should know? (optional)</label>
            <textarea id="lead-message" className="input" rows={3} value={f.message} onChange={set('message')} placeholder="Patients a day, session timings, number of doctors" />
          </div>
          {/* Honeypot: hidden from people, filled by bots; the API stores nothing when it has a value. */}
          <input className="hp" type="text" name="website" tabIndex={-1} autoComplete="off" aria-hidden />
          {fail && <p className="err" role="alert">{fail}</p>}
          <button className="btn primary lg" disabled={busy} aria-busy={busy}>
            {busy ? <><span className="spinner" aria-hidden />Sending…</> : <>Request a call <Icon name="arrowRight" /></>}
          </button>
        </form>
      )}
    </section>
  );
}
