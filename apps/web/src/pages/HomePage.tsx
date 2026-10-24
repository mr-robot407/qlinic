import { Link } from 'react-router-dom';

export function HomePage() {
  return (
    <main className="home">
      <div className="row" style={{ justifyContent: 'space-between' }}>
        <span className="brand"><span className="mark" aria-hidden>Q</span>Qlinic</span>
        <Link className="btn" to="/console">Clinic sign-in</Link>
      </div>

      <section className="home-hero">
        <div>
          <span className="label">For clinics in Srinagar</span>
          <h1>Your turn, without the wait.</h1>
          <p>
            Patients book a token from home, watch the queue move live and get an alert when it’s time to leave. Your reception runs the queue from one
            simple screen.
          </p>
        </div>
        <div className="home-card" aria-label="Example token">
          <span className="label">Live token status</span>
          <span className="muted small">Your token</span>
          <span className="token-no">27</span>
          <div className="perf" />
          <b>Now serving 18</b>
          <span className="muted small">We’ll alert you when 3 patients are ahead.</span>
        </div>
      </section>

      <section className="stack" style={{ gap: 18 }}>
        <h2 style={{ fontSize: 26 }}>How it works</h2>
        <div className="steps">
          <div className="step"><span className="label">Step 1</span><b>Scan</b><p className="muted small">Patients scan the QR poster at the clinic or open its link.</p></div>
          <div className="step"><span className="label">Step 2</span><b>Book</b><p className="muted small">They verify their mobile number and get a token. No app to install.</p></div>
          <div className="step"><span className="label">Step 3</span><b>Track</b><p className="muted small">The token page shows who’s inside, how many are ahead and when to leave.</p></div>
          <div className="step"><span className="label">Step 4</span><b>Arrive</b><p className="muted small">An alert arrives a few patients before their turn. Walk-ins still get tokens at the desk.</p></div>
        </div>
      </section>

      <section className="home-card">
        <h2 style={{ fontSize: 22 }}>Run a clinic?</h2>
        <p className="muted">
          Qlinic is free for the first month. We set it up in person and train your receptionist. Write to <span className="num">hello@qlinic.in</span>.
        </p>
      </section>

      <footer className="home-foot">
        <span>© {new Date().getFullYear()} Qlinic</span>
        <span>We store only the patient’s name, mobile number and token for each visit. No medical records.</span>
      </footer>
    </main>
  );
}
