import { useEffect } from 'react';
import { useParams } from 'react-router-dom';
import { Qr } from '../components/Qr';
import { bookingOpenAt, clinicTime, clock, hhmm } from '../lib/queue';
import { useLiveQueue, useNow } from '../lib/useLiveQueue';

/** Full-screen waiting-room display. Open on a TV browser or a tablet. */
export function TvPage() {
  const { slug = '' } = useParams();
  const { clinic, snapshot, error, syncedAt } = useLiveQueue(slug);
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
  // Outside booking hours with nobody left in the queue, the session is over (or not started).
  const closed = !bookingOpenAt(clinic, now) && snapshot.servingNo === null && !snapshot.waiting.length;
  const opensLater = clinicTime(now) < clinic.bookingOpensAt;
  return (
    <main className="tv">
      <header className="tv-head">
        <span>{clinic.doctorName} · {clinic.room}</span>
        {/* A frozen screen must not pass for a quiet queue. */}
        {error && <span className="tv-stale" role="status">No connection · last updated {clock(syncedAt)}</span>}
        <span className="num">{clock(now)}</span>
      </header>
      {closed ? (
        <section className="tv-body">
          <div>
            <div className="tv-label">{clinic.sessionLabel}</div>
            <div className="tv-idle">{opensLater ? `Opens at ${hhmm(clinic.bookingOpensAt)}` : 'Closed for today'}</div>
          </div>
          {!opensLater && (
            <div>
              <div className="tv-label">Next session</div>
              <p className="tv-empty">Book from home after {hhmm(clinic.bookingOpensAt)}</p>
            </div>
          )}
        </section>
      ) : (
        <section className="tv-body">
          <div>
            <div className="tv-label">{snapshot.paused ? 'Queue paused' : 'Now serving'}</div>
            {snapshot.servingNo !== null ? (
              <div className="tv-now" aria-live="polite"><span key={snapshot.servingNo} className="tick">{snapshot.servingNo}</span></div>
            ) : (
              <div className="tv-idle" aria-live="polite">{snapshot.paused ? 'Back soon' : 'Starting soon'}</div>
            )}
          </div>
          <div>
            <div className="tv-label">Next</div>
            {next.length ? <div className="tv-next">{next.map((n) => <span key={n} className="tick">{n}</span>)}</div> : <p className="tv-empty">No one waiting</p>}
            <p className="tv-label tv-count">{snapshot.waiting.length} waiting · about {snapshot.avgMinutes} min each</p>
          </div>
        </section>
      )}
      <footer className="tv-foot">
        <span className="tv-book">
          <Qr text={`${window.location.origin}/c/${clinic.slug}`} label="QR code to book a token from your phone" />
          <span>Next time, book from home. Scan with your phone.<b className="num">{window.location.host}/c/{clinic.slug}</b></span>
        </span>
        <span>Qlinik</span>
      </footer>
    </main>
  );
}
