import { lazy, Suspense, useEffect, useRef, type ReactNode } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { Brand, Icon, type IconName } from '../components/Icon';
import { clinicDate } from '../lib/queue';

/** Scroll-triggered reveal: adds 'revealed' class when element enters viewport */
function useReveal<T extends HTMLElement>() {
  const ref = useRef<T>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el || matchMedia('(prefers-reduced-motion: reduce)').matches) {
      el?.classList.add('revealed');
      return;
    }
    const observer = new IntersectionObserver(
      (entries) => { if (entries[0]?.isIntersecting) { el.classList.add('revealed'); observer.disconnect(); } },
      { threshold: 0.15, rootMargin: '0px 0px -60px 0px' }
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, []);
  return ref;
}

// Below the hero, so it loads as its own chunk and keeps the main bundle flat.
const Directory = lazy(() => import('../components/Directory').then((m) => ({ default: m.Directory })));

export type Item = { icon: IconName; title: string; body: ReactNode };

const patientFeatures: Item[] = [
  { icon: 'clock', title: 'See the queue live', body: 'Who’s inside, how many are ahead of you and roughly when you’ll be called.' },
  { icon: 'bell', title: 'An alert when it’s time to leave', body: 'One push a few patients before your turn, and another when it’s time to walk in.' },
  { icon: 'phone', title: 'No app to install', body: 'Your token opens in your phone’s browser. Your mobile number is your sign-in.' },
  { icon: 'shield', title: 'Only what’s needed', body: 'We keep your name, mobile number and token for the visit. No medical records, and public screens show token numbers only.' },
];

const patientSteps = [
  { title: 'Scan', body: 'Find your doctor above, scan the QR poster at the clinic, or open the link it shared.' },
  { title: 'Book', body: 'Verify your mobile number and get your token in seconds.' },
  { title: 'Track', body: 'Your token page updates live and shows when to leave home.' },
  { title: 'Arrive', body: 'An alert lands a few patients before your turn. No phone? The desk still gives walk-in tokens.' },
];


const patientFaq = [
  { q: 'Do I need to download an app?', a: 'No. Your token opens in your phone browser. Your mobile number is your sign-in.' },
  { q: 'What if I do not have a smartphone?', a: 'The clinic desk still gives walk-in tokens. Qlinik works alongside the existing system.' },
  { q: 'How do I know when to leave home?', a: 'Your token page shows a time based on the queue pace. You can also turn on push alerts.' },
  { q: 'Is my medical information stored?', a: 'No. Qlinik holds your place in line - name, mobile and token. No diagnosis or history.' },
  { q: 'Can I book for someone else?', a: 'Yes. Enter their name and your mobile number. You get the alerts and hand them the token.' },
];

/** `/`: for patients, who are most visitors. Clinics get a sub-CTA to /clinics. */
export function HomePage() {
  useTop('Qlinik · Book your clinic token from home');
  return (
    <>
      <Nav>
        <a className="text-link hide-sm" href="#find">Find a doctor</a>
        <a className="text-link hide-sm" href="#how">How it works</a>
        <Link className="text-link" to="/clinics">For clinics</Link>
      </Nav>
      <main className="home" id="main">
        <MyToken />
        <Hero
          title={['Wait at home,', ' not on the clinic bench']}
          lede="Book a token from your phone, watch the queue move and get an alert when it’s time to leave. No app to install."
        >
          <HeroSearch />
        </Hero>
        <Suspense fallback={<section id="find" className="find" />}>
          <Directory />
        </Suspense>
        <Features title={['Your place in line,', ' in your pocket']} items={patientFeatures} />
        <Steps title="From QR poster to “you’re next” in four steps" items={patientSteps} />
        <FAQ items={patientFaq} />
        <ClinicCTA />
        <Footer />
      </main>
    </>
  );
}

/** Today's token, remembered by the token page, so opening Qlinik from the Home Screen leads straight back to it. */
function MyToken() {
  let last: { slug: string; date: string; no: number; doctor: string } | null = null;
  try {
    last = JSON.parse(localStorage.getItem('qlinic.last') ?? 'null');
  } catch {}
  if (!last || last.date !== clinicDate(Date.now())) return null;
  return (
    <Link className="my-token" to={`/c/${last.slug}`}>
      <span className="live-dot">Your token today</span>
      <b>Token {last.no} · {last.doctor}</b>
      <Icon name="arrowRight" />
    </Link>
  );
}

/** Search first, like the big booking sites: hands the query to the directory via ?q= and jumps to it. */
function HeroSearch() {
  const navigate = useNavigate();
  return (
    <form
      className="hero-search"
      role="search"
      onSubmit={(e) => {
        e.preventDefault();
        const q = String(new FormData(e.currentTarget).get('q') ?? '').trim();
        navigate({ search: q ? `?${new URLSearchParams({ q })}` : '', hash: '#find' }, { replace: true });
        document.getElementById('find')?.scrollIntoView();
      }}
    >
      <label className="find-search">
        <Icon name="search" />
        <span className="sr-only">Search doctors</span>
        <input className="input" name="q" type="search" placeholder="Doctor, specialty or area" autoComplete="off" enterKeyHint="search" />
      </label>
      <button className="btn primary lg">Find a doctor</button>
    </form>
  );
}

// BrowserRouter keeps the scroll position across routes and ignores #hashes:
// start each page at its #section (footer links) or the top, and name it.
export function useTop(title: string) {
  const { hash } = useLocation();
  useEffect(() => {
    document.title = title;
    const el = hash ? document.getElementById(hash.slice(1)) : null;
    if (el) el.scrollIntoView();
    else window.scrollTo(0, 0);
  }, [title, hash]);
}

export function Nav({ children }: { children: ReactNode }) {
  return (
    <header className="nav">
      <a className="skip" href="#main">Skip to content</a>
      <div className="nav-in">
        <Brand />
        <nav className="nav-links" aria-label="Main">{children}</nav>
      </div>
    </header>
  );
}

export function Hero({ title, lede, children, visual }: { title: [string, string] | string; lede: string; children: ReactNode; visual?: ReactNode }) {
  const [t1, t2] = Array.isArray(title) ? title : [title, ''];
  return (
    <section className="home-hero">
      <div>
        <h1>{t1}{t2 && <span className="accent">{t2}</span>}</h1>
        <p className="lede">{lede}</p>
        <div className="hero-cta">{children}</div>
      </div>
      {visual ?? (
        <div className="demo" role="img" aria-label="Example token 27: now serving 18, 8 patients ahead, leave home by 11:25">
          <PaperSlip />
          <div className="push" aria-hidden>
            <span className="ab-ic"><Icon name="bell" /></span>
            <p>Turn alert is on<small>We’ll notify you when 3 patients are ahead</small></p>
          </div>
        </div>
      )}
    </section>
  );
}

export function Features({ title, items }: { title: [string, string] | string; items: Item[] }) {
  const [t1, t2] = Array.isArray(title) ? title : [title, ''];
  const ref = useReveal<HTMLElement>();
  return (
    <section id="features" ref={ref} data-reveal>
      <div className="sec-head">
        <h2>{t1}{t2 && <span className="accent">{t2}</span>}</h2>
      </div>
      <div className="feat-list">
        {items.map((f, i) => (
          <article key={f.title} className="feat" data-reveal-delay={i % 4}>
            <Icon name={f.icon} size={18} />
            <h3>{f.title}</h3>
            <p>{f.body}</p>
          </article>
        ))}
      </div>
    </section>
  );
}

export function Steps({ title, items }: { title: string; items: { title: string; body: string }[] }) {
  const ref = useReveal<HTMLElement>();
  return (
    <section id="how" ref={ref} data-reveal>
      <div className="sec-head">
        <h2>{title}</h2>
      </div>
      <ol className="steps">
        {items.map((s, i) => (
          <li key={s.title} className="step" data-reveal-delay={i}>
            <b>{s.title}</b>
            <p>{s.body}</p>
          </li>
        ))}
      </ol>
    </section>
  );
}


export function FAQ({ items }: { items: { q: string; a: string }[] }) {
  const ref = useReveal<HTMLElement>();
  return (
    <section id="faq" className="faq" ref={ref} data-reveal>
      <div className="sec-head">
        <h2>Common questions</h2>
      </div>
      <dl className="faq-list">
        {items.map((f, i) => (
          <details key={f.q} className="faq-item" data-reveal-delay={Math.min(i, 4)}>
            <summary>{f.q}</summary>
            <dd>{f.a}</dd>
          </details>
        ))}
      </dl>
    </section>
  );
}

function ClinicCTA() {
  const ref = useReveal<HTMLElement>();
  return (
    <section className="cta" ref={ref} data-reveal>
      <div>
        <h2>Run a clinic?</h2>
        <p>Give your waiting room its time back. Free for the first month. We set Qlinik up at your clinic and train your receptionist.</p>
      </div>
      <div className="hero-cta">
        <Link className="btn primary lg" to="/clinics">Qlinik for clinics <Icon name="arrowRight" /></Link>
        <Link className="btn lg" to="/console">Clinic sign-in</Link>
      </div>
    </section>
  );
}

export function Footer() {
  return (
    <footer className="home-foot">
      <div className="foot-brand">
        <Brand />
        <p>We store only the patient’s name, mobile number and token for each visit. No medical records.</p>
      </div>
      <nav className="foot-cols" aria-label="Footer">
        <div>
          <b>Patients</b>
          <Link to="/#find">Find a doctor</Link>
          <Link to="/#how">How it works</Link>
        </div>
        <div>
          <b>Clinics</b>
          <Link to="/clinics">Qlinik for clinics</Link>
          <Link to="/clinics#contact">Set up your clinic</Link>
          <Link to="/console">Clinic sign-in</Link>
        </div>
        <div>
          <b>Contact</b>
          <a href="https://wa.me/919906128524">WhatsApp</a>
          <a href="mailto:hello@qlinik.in">hello@qlinik.in</a>
          <a href="https://instagram.com/qlinik.in">@qlinik.in</a>
        </div>
      </nav>
      <span className="foot-copy">© {new Date().getFullYear()} Qlinik</span>
    </footer>
  );
}

/** The hero token: a paper slip from the clinic's front desk. */
function PaperSlip() {
  return (
    <div className="slip">
      <div className="slip-head"><span>Morning session</span><span>Room 2</span></div>
      <div>
        <span className="slip-head">Your token</span>
        <div className="slip-no">27</div>
      </div>
      <div className="perf" />
      <dl>
        <div><dt>Now serving</dt><dd>18</dd></div>
        <div><dt>Ahead of you</dt><dd>8</dd></div>
        <div><dt>Expected around</dt><dd>11:40</dd></div>
        <div><dt>Leave home by</dt><dd>11:25</dd></div>
      </dl>
      <div className="slip-bar" aria-hidden><i /></div>
    </div>
  );
}
