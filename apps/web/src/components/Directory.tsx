import { useEffect, useMemo, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { api } from '../lib/api';
import { clinicTime, hhmm, matches, waitIfBookedNow } from '../lib/queue';
import type { PublicClinic, Snapshot } from '../lib/types';
import { Icon } from './Icon';

type Row = { clinic: PublicClinic; snapshot: Snapshot };

function status({ clinic, snapshot: s }: Row, now: number): { text: string; live: boolean } {
  if (s.paused) return { text: 'Paused for now', live: false };
  const waiting = s.waiting.length;
  const wait = s.bookingOpen && s.onlineLeft > 0 ? waitIfBookedNow(s, now) : 0;
  const tail = wait > 0 ? ` · ~${wait} min wait` : '';
  if (s.servingNo !== null) return { text: `Now serving ${s.servingNo} · ${waiting} waiting${tail}`, live: true };
  if (waiting) return { text: `${waiting} waiting${tail}`, live: true };
  if (s.bookingOpen) return { text: 'No wait right now', live: true };
  return { text: clinicTime(now) < clinic.bookingOpensAt ? `Opens at ${hhmm(clinic.bookingOpensAt)}` : 'Closed for today', live: false };
}

export function Directory() {
  const [rows, setRows] = useState<Row[] | null>(null);
  const [failed, setFailed] = useState(false);
  const fromUrl = new URLSearchParams(useLocation().search).get('q') ?? '';
  const [q, setQ] = useState(fromUrl);
  // The hero search hands its query over in ?q=.
  useEffect(() => setQ(fromUrl), [fromUrl]);

  useEffect(() => {
    const load = () =>
      api<{ clinics: Row[] }>('GET', '/public/clinics')
        .then((r) => (setRows(r.clinics), setFailed(false)))
        .catch(() => setFailed(true));
    load();
    // Queue numbers go stale; refresh while the tab is visible.
    const id = setInterval(() => document.visibilityState === 'visible' && load(), 30_000);
    return () => clearInterval(id);
  }, []);

  const query = q.trim();
  const shown = useMemo(() => (rows ?? []).filter((r) => !query || matches(r.clinic, query)), [rows, query]);
  const now = Date.now();
  // One-tap chips from the specialties actually listed, never a made-up list.
  const specialties = useMemo(() => [...new Set((rows ?? []).map((r) => r.clinic.specialty.split(' · ')[0] ?? ''))].sort(), [rows]);

  return (
    <section id="find" className="find">
      <div className="sec-head">
        <span className="label">Clinics on Qlinik</span>
        <h2>Find your doctor</h2>
      </div>

      <label className="find-search">
        <Icon name="search" />
        <span className="sr-only">Search doctors</span>
        <input className="input" type="search" placeholder="Doctor, specialty or area" value={q} onChange={(e) => setQ(e.target.value)} autoComplete="off" />
      </label>

      {specialties.length > 1 && (
        <div className="find-chips" role="group" aria-label="Popular specialties">
          {specialties.map((s) => (
            <button key={s} type="button" className="chip" aria-pressed={query.toLowerCase() === s.toLowerCase()} onClick={() => setQ(query.toLowerCase() === s.toLowerCase() ? '' : s)}>
              {s}
            </button>
          ))}
        </div>
      )}

      {rows === null && !failed && <p className="find-note muted">Loading clinics…</p>}
      {failed && !rows && <p className="find-note muted">Couldn’t load clinics. You can still book from the QR poster at your clinic.</p>}
      {rows && !rows.length && <p className="find-note muted">No clinics listed yet. Scan the QR poster at your clinic to book.</p>}
      {rows && rows.length > 0 && !shown.length && (
        <p className="find-note muted">No doctor matches “{query}”. Try a shorter name, or scan the QR poster at your clinic.</p>
      )}

      {shown.length > 0 && (
        <ul className="dir" aria-label={query ? `${shown.length} matching doctors` : 'All doctors'}>
          {shown.map((r) => {
            const st = status(r, now);
            return (
              <li key={r.clinic.slug}>
                <Link className="dir-row" to={`/c/${r.clinic.slug}`}>
                  <span className="dir-who">
                    <b>{r.clinic.doctorName}</b>
                    <span>{r.clinic.specialty} · {r.clinic.area}</span>
                  </span>
                  <span className={st.live ? 'dir-status live-dot' : 'dir-status live-dot offline'}>{st.text}</span>
                  <Icon name="arrowRight" />
                </Link>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
