import { useEffect } from 'react';
import { useParams } from 'react-router-dom';
import { clock } from '../lib/queue';
import { useLiveQueue, useNow } from '../lib/useLiveQueue';

/** Full-screen waiting-room display. Open on a TV browser or a tablet. */
export function TvPage() {
  const { slug = '' } = useParams();
  const { clinic, snapshot, error } = useLiveQueue(slug);
  const now = useNow(30_000);

  // Keep the screen awake where the browser allows it.
  useEffect(() => {
    let lock: { release: () => Promise<void> } | null = null;
    const nav = navigator as Navigator & { wakeLock?: { request: (t: 'screen') => Promise<{ release: () => Promise<void> }> } };
    const request = () => nav.wakeLock?.request('screen').then((l) => (lock = l)).catch(() => {});
    void request();
    const onVisible = () => document.visibilityState === 'visible' && void request();
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      document.removeEventListener('visibilitychange', onVisible);
      void lock?.release();
    };
  }, []);

  if (!clinic || !snapshot) {
    return <main className="tv"><p>{error ? error.message : 'Loading…'}</p></main>;
  }
  const next = snapshot.waiting.slice(0, 5);
  return (
    <main className="tv">
      <header className="tv-head">
        <span>{clinic.doctorName} · {clinic.room}</span>
        <span className="num">{clock(now)}</span>
      </header>
      <section className="tv-body">
        <div>
          <div className="tv-label">{snapshot.paused ? 'Queue paused' : 'Now serving'}</div>
          <div className="tv-now" aria-live="polite">{snapshot.servingNo ?? '—'}</div>
        </div>
        <div>
          <div className="tv-label">Next</div>
          <div className="tv-next">{next.length ? next.map((n) => <span key={n}>{n}</span>) : <span>—</span>}</div>
          <p className="tv-label" style={{ marginTop: '4vh' }}>{snapshot.waiting.length} waiting · about {snapshot.avgMinutes} min each</p>
        </div>
      </section>
      <footer className="tv-foot">
        <span>Next time, book from home: {window.location.host}/c/{clinic.slug}</span>
        <span>Qlinic</span>
      </footer>
    </main>
  );
}
