import { useEffect, useRef } from 'react';
import { qrMatrix } from '../lib/qr';
import type { PublicClinic } from '../lib/types';

// A4 at 150 dpi: sharp in print, light enough for a phone to draw and save.
const W = 1240;
const H = 1754;
const INK = '#1f1b16';
const MUTED = '#6b635a';
const EMBER = '#c2410c';

/** One drawing feeds all three outputs: the preview, the saved photo and the print / PDF. */
function draw(canvas: HTMLCanvasElement, clinic: PublicClinic, url: string) {
  const g = canvas.getContext('2d');
  if (!g) return;
  g.fillStyle = '#fff';
  g.fillRect(0, 0, W, H);
  g.textAlign = 'center';
  // Shrinks long names to fit instead of running off the page.
  const line = (text: string, y: number, size: number, weight: number, color: string, x = W / 2, max = W - 200, font = 'Inter') => {
    for (; size > 18; size -= 2) {
      g.font = `${weight} ${size}px "${font}", sans-serif`;
      if (g.measureText(text).width <= max) break;
    }
    g.fillStyle = color;
    g.fillText(text, x, y);
  };

  // Clinic header
  line(clinic.doctorName, 200, 96, 600, INK);
  let y = 266;
  for (const t of [`${clinic.specialty} · ${clinic.area}`, clinic.sessionLabel, clinic.address]) {
    if (!t) continue;
    line(t, y, 36, 400, MUTED);
    y += 52;
  }
  g.fillStyle = EMBER;
  g.fillRect(W / 2 - 60, y, 120, 6);

  line('Book your token from home', y + 124, 76, 600, INK);
  line('Scan with your phone camera. No app to install.', y + 184, 36, 400, MUTED);

  // QR code, with the 4-module quiet zone scanners need
  const m = qrMatrix(url);
  const cell = Math.floor(640 / (m.length + 8));
  const side = cell * (m.length + 8);
  const x0 = (W - side) / 2;
  const y0 = y + 220;
  g.strokeStyle = '#e4dccf';
  g.lineWidth = 3;
  g.beginPath();
  g.roundRect(x0 - 16, y0 - 16, side + 32, side + 32, 28);
  g.stroke();
  g.fillStyle = '#000';
  m.forEach((row, r) => row.forEach((on, c) => on && g.fillRect(x0 + (c + 4) * cell, y0 + (r + 4) * cell, cell, cell)));
  line(url.replace(/^https?:\/\//, ''), y0 + side + 70, 34, 500, INK, W / 2, W - 200, 'Inter');

  // Three steps
  const steps = [['Scan', 'this code'], ['Enter your name', 'and mobile number'], ['Come when your', 'turn is near']];
  const sy = y0 + side + 160;
  steps.forEach(([a, b], i) => {
    const x = (W / 6) * (i * 2 + 1);
    line(String(i + 1), sy, 44, 500, EMBER, x, 300, 'Inter');
    line(a!, sy + 56, 30, 500, INK, x, 360);
    line(b!, sy + 96, 30, 500, INK, x, 360);
  });

  // Qlinik brand: the mark from the site header, then the name
  g.font = '600 48px "Sora", sans-serif';
  const bw = 64 + 20 + g.measureText('Qlinik').width;
  const bx = (W - bw) / 2;
  const by = H - 150;
  g.fillStyle = INK;
  g.beginPath();
  g.roundRect(bx, by, 64, 64, 16);
  g.fill();
  g.strokeStyle = '#fff';
  g.lineWidth = 6;
  g.lineCap = 'round';
  g.beginPath();
  g.arc(bx + 29, by + 29, 14, 0, Math.PI * 2);
  g.moveTo(bx + 40, by + 40);
  g.lineTo(bx + 49, by + 49);
  g.stroke();
  g.textAlign = 'left';
  g.fillStyle = INK;
  g.fillText('Qlinik', bx + 84, by + 49);
  g.textAlign = 'center';
  line('Your turn, without the wait · qlinik.in', H - 46, 28, 400, MUTED);
}

/** The clinic's QR poster: preview, print or save as PDF, or save as a photo. */
export default function Poster({ clinic, url, onClose }: { clinic: PublicClinic; url: string; onClose: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    if (!dialog.current?.open) dialog.current?.showModal();
    let live = true;
    // Canvas text silently falls back to a system font unless the web fonts have loaded,
    // and line()'s shrink-to-fit loop would then measure the wrong face. Load the faces we
    // draw with, then wait for document.fonts.ready so nothing is still pending.
    Promise.all(['600 48px "Sora"', '400 36px "Inter"', '500 34px "Inter"'].map((f) => document.fonts.load(f)))
      .then(() => document.fonts.ready)
      .catch(() => {})
      .then(() => live && canvas.current && draw(canvas.current, clinic, url));
    return () => {
      live = false;
    };
  }, [clinic, url]);

  const save = () =>
    canvas.current?.toBlob((blob) => {
      if (!blob) return;
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = `qlinik-poster-${clinic.slug}.png`;
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 1000);
    }, 'image/png');

  return (
    <dialog ref={dialog} className="poster" onClose={onClose} aria-labelledby="poster-title">
      <div className="poster-bar">
        <h2 id="poster-title">QR poster</h2>
        <button className="btn ghost" onClick={() => dialog.current?.close()}>Close</button>
      </div>
      <canvas ref={canvas} width={W} height={H} role="img" aria-label={`Poster for ${clinic.doctorName} with a QR code that opens ${url}`} />
      <div className="poster-actions">
        <button className="btn primary lg" onClick={() => window.print()}>Print or save as PDF</button>
        <button className="btn lg" onClick={save}>Save as photo</button>
      </div>
      <p className="hint">Stick it on the clinic door and at the reception desk. To keep a PDF, choose “Save as PDF” in the print window.</p>
    </dialog>
  );
}
