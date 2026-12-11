import { useEffect } from 'react';
import { useLocation } from 'react-router-dom';

// index.html ships the home page's canonical, description and OG tags. Without this they
// stay on every route, so /clinics and /c/<slug> declare themselves duplicates of home.
const DESCRIPTIONS: [RegExp, string][] = [
  [/^\/$/, 'Book your clinic token from your phone, watch the queue move and get an alert when it’s time to leave. Clinics in Srinagar.'],
  [/^\/clinics\/?$/, 'Run your clinic queue from one screen. Patients book tokens from their phone and arrive when it’s nearly their turn. Free for the first month.'],
  [/^\/c\/[^/]+\/?$/, 'See the live queue and book your token from your phone. Watch how many patients are ahead of you and get an alert before your turn.'],
];

// Staff screens and unknown paths must not be indexed. Amplify answers unknown paths with
// index.html at status 200 (its "404" rule redirects instead of serving a 404, which is worse),
// so this noindex is what keeps soft 404s out of the index.
// shortcut: unknown paths still return 200, upgrade when the host can serve a real 404 status.
// /c/demo-* is seeded demo data (services/api/scripts/seed-demo.ts): invented doctors
// must never be indexed as real practices.
const NOINDEX = [/^\/console\/?$/, /^\/tv\//, /^\/c\/demo-/];

function setMeta(selector: string, attr: string, value: string) {
  document.head.querySelector(selector)?.setAttribute(attr, value);
}

export function RouteMeta() {
  const { pathname } = useLocation();

  useEffect(() => {
    const canonical = window.location.origin + (pathname === '/' ? '/' : pathname.replace(/\/$/, ''));
    setMeta('link[rel=canonical]', 'href', canonical);
    setMeta('meta[property="og:url"]', 'content', canonical);

    const description = DESCRIPTIONS.find(([re]) => re.test(pathname))?.[1];
    if (description) {
      setMeta('meta[name=description]', 'content', description);
      setMeta('meta[property="og:description"]', 'content', description);
    }

    const indexable = description !== undefined && !NOINDEX.some((re) => re.test(pathname));
    let robots = document.head.querySelector('meta[name=robots]');
    if (!indexable && !robots) {
      robots = document.createElement('meta');
      robots.setAttribute('name', 'robots');
      document.head.appendChild(robots);
    }
    if (robots) robots.setAttribute('content', indexable ? 'index, follow' : 'noindex, follow');
  }, [pathname]);

  // Pages set their own title, lazily and asynchronously (lazy routes, PatientPage's live
  // token title), so watch <title> instead of reading it once per navigation.
  useEffect(() => {
    const sync = () => setMeta('meta[property="og:title"]', 'content', document.title);
    sync();
    const title = document.querySelector('title');
    if (!title) return;
    const observer = new MutationObserver(sync);
    observer.observe(title, { childList: true });
    return () => observer.disconnect();
  }, []);

  return null;
}
