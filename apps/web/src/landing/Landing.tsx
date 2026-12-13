import { QToken } from '../components/QToken';

/**
 * The marketing page. Authored in React but rendered to static HTML at build time in
 * slice 4, so `/` ships no React runtime. It must therefore not import anything that
 * touches react-router or browser-only APIs during render — notably HomePage.tsx, whose
 * Nav/Hero/Footer are shared with /clinics and call useLocation().
 *
 * Content here is the slice 3 skeleton: enough real structure to prove routing. Slice 5
 * builds the designed hero, and slices 6-8 add the remaining sections.
 */
export function Landing() {
  return (
    <>
      <header className="lp-head">
        <a className="brand" href="/">
          <span className="mark">
            <QToken size={24} />
          </span>
          Qlinik
        </a>
        <nav className="lp-nav" aria-label="Main">
          <a href="#how">How it works</a>
          <a href="#clinics">For clinics</a>
          <a href="#faq">FAQ</a>
          <a className="btn primary" href="#waitlist">
            Join the waitlist
          </a>
        </nav>
      </header>

      <main id="main" className="lp-main">
        <section className="lp-hero">
          <h1>Leave home when it&rsquo;s your turn.</h1>
          <p className="lp-sub">Clinic &amp; OPD tokens, on your phone.</p>
          <p className="lp-lede">
            Book your token, follow the queue live, and get an alert when it&rsquo;s time to leave. No app to
            install.
          </p>
          <div className="lp-cta">
            <a className="btn primary lg" href="#waitlist">
              Join the waitlist
            </a>
            <a className="btn lg" href="#clinics">
              Bring Qlinik to your clinic
            </a>
          </div>
          <p className="lp-where">Now starting in Srinagar.</p>
          <p className="lp-find">
            <a href="/clinics">Find your clinic</a>
          </p>
        </section>
      </main>

      <footer className="lp-foot">
        <p>
          <a href="mailto:hello@qlinik.in">hello@qlinik.in</a> &middot; Srinagar, Kashmir
        </p>
        <p>
          <a href="/privacy">Privacy</a>
        </p>
        <p className="lp-copy">&copy; 2026 Qlinik</p>
      </footer>
    </>
  );
}
