import { Brand, Icon } from '../components/Icon';

export function NotFound() {
  return (
    <main className="patient">
      <div className="p-top"><Brand /></div>
      <span className="label">Error 404</span>
      <h1 className="nf-title">Page not found</h1>
      <p className="muted">Check the link, or scan the QR poster at the clinic again.</p>
      <a className="btn lg self-start" href="/">Back to home <Icon name="arrowRight" /></a>
    </main>
  );
}
