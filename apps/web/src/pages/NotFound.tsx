import { Link } from 'react-router-dom';

export function NotFound() {
  return (
    <main className="patient">
      <Link to="/" className="brand"><span className="mark" aria-hidden>Q</span>Qlinic</Link>
      <h1>Page not found</h1>
      <p className="muted">Check the link, or scan the QR poster at the clinic again.</p>
    </main>
  );
}
