import { useEffect, useRef } from 'react';
import { qrMatrix } from '../lib/qr';
import type { PublicClinic } from '../lib/types';

// A4 at 150 dpi: sharp in print, light enough for a phone to draw and save.
const W = 1240;
const H = 1754;
const NAVY = '#1b2b4b';
const MIST = '#f4f6fa';
const SAFFRON = '#f5a524';
const WHITE = '#ffffff';
const MUTED = '#5c6a7a';

/** One drawing feeds all three outputs: the preview, the saved photo and the print / PDF. */
function draw(canvas: HTMLCanvasElement, clinic: PublicClinic, url: string) {
  const g = canvas.getContext('2d');
  if (!g) return;

  const MARGIN = 48;
  const INNER_RADIUS = 32;
  const NOTCH_SIZE = 28;

  // Navy background
  g.fillStyle = NAVY;
  g.fillRect(0, 0, W, H);

  // White/mist inner card with rounded corners
  g.fillStyle = MIST;
  g.beginPath();
  g.roundRect(MARGIN, MARGIN, W - MARGIN * 2, H - MARGIN * 2 - 160, INNER_RADIUS);
  g.fill();

  // Side notches for ticket effect
  g.fillStyle = NAVY;
  const notchY = (H - 160) / 2;
  g.beginPath();
  g.arc(MARGIN, notchY, NOTCH_SIZE, 0, Math.PI * 2);
  g.fill();
  g.beginPath();
  g.arc(W - MARGIN, notchY, NOTCH_SIZE, 0, Math.PI * 2);
  g.fill();

  g.textAlign = 'center';
  const line = (text: string, y: number, size: number, weight: number, color: string, x = W / 2, max = W - 200, font = 'Inter') => {
    for (; size > 18; size -= 2) {
      g.font = `${weight} ${size}px "${font}", sans-serif`;
      if (g.measureText(text).width <= max) break;
    }
    g.fillStyle = color;
    g.fillText(text, x, y);
  };

  // Qlinik logo at top - icon + wordmark centered as a unit
  const logoY = 140;
  const logoSize = 64;
  const logoGap = 16;
  g.font = '700 56px "Sora", sans-serif';
  const wordmarkW = g.measureText('qlinik').width;
  const totalLogoW = logoSize + logoGap + wordmarkW;
  const logoX = (W - totalLogoW) / 2;

  // Icon box
  g.fillStyle = NAVY;
  g.beginPath();
  g.roundRect(logoX, logoY - logoSize / 2, logoSize, logoSize, 16);
  g.fill();
  // Search icon inside
  g.strokeStyle = WHITE;
  g.lineWidth = 5;
  g.lineCap = 'round';
  g.beginPath();
  g.arc(logoX + logoSize / 2 - 6, logoY - 6, 14, 0, Math.PI * 2);
  g.moveTo(logoX + logoSize / 2 + 6, logoY + 6);
  g.lineTo(logoX + logoSize / 2 + 14, logoY + 14);
  g.stroke();
  // Wordmark
  g.fillStyle = NAVY;
  g.textAlign = 'left';
  g.fillText('qlinik', logoX + logoSize + logoGap, logoY + 18);
  g.textAlign = 'center';

  // Headline: "Leave home when it's your turn."
  let y = 310;
  line('Leave home', y, 84, 700, NAVY, W / 2, W - 160, 'Sora');
  line("when it's", y + 90, 84, 700, NAVY, W / 2, W - 160, 'Sora');
  g.font = '700 84px "Sora", sans-serif';
  g.fillStyle = SAFFRON;
  g.fillText('your turn.', W / 2, y + 180);

  // Subheadline
  line('Clinic & OPD tokens, on your phone.', y + 250, 36, 500, MUTED);

  // Doctor info
  y = y + 320;
  line(clinic.doctorName, y, 48, 600, NAVY, W / 2, W - 160, 'Sora');
  line(`${clinic.specialty} · ${clinic.area}`, y + 56, 32, 400, MUTED);

  // QR code section
  const m = qrMatrix(url);
  const cell = Math.floor(440 / (m.length + 8));
  const side = cell * (m.length + 8);
  const x0 = (W - side) / 2;
  const y0 = y + 100;

  // QR box
  g.fillStyle = WHITE;
  g.beginPath();
  g.roundRect(x0 - 24, y0 - 24, side + 48, side + 48, 20);
  g.fill();
  g.strokeStyle = '#dde3ec';
  g.lineWidth = 2;
  g.stroke();

  // QR code
  g.fillStyle = NAVY;
  m.forEach((row, r) => row.forEach((on, c) => on && g.fillRect(x0 + (c + 4) * cell, y0 + (r + 4) * cell, cell, cell)));

  // "Scan for early access" label
  line('Scan for', y0 + side + 70, 32, 600, NAVY);
  g.fillStyle = SAFFRON;
  g.font = '600 32px "Inter", sans-serif';
  g.fillText('early access', W / 2, y0 + side + 110);

  // Three steps
  const steps = [['Book', 'a clinic token'], ['Watch', 'the queue'], ['Leave', 'on our alert']];
  const sy = y0 + side + 180;
  steps.forEach(([a, b], i) => {
    const x = (W / 6) * (i * 2 + 1);
    g.font = '700 48px "Sora", sans-serif';
    g.fillStyle = SAFFRON;
    g.fillText(String(i + 1), x, sy);
    line(a!, sy + 48, 28, 600, NAVY, x, 320);
    line(b!, sy + 80, 28, 400, MUTED, x, 320);
  });

  // Navy footer
  const footerY = H - 160;
  g.fillStyle = NAVY;
  g.fillRect(0, footerY, W, 160);

  // Footer content
  g.fillStyle = WHITE;
  g.textAlign = 'left';
  g.font = '700 44px "Sora", sans-serif';
  g.fillText('qlinik.in', 80, footerY + 70);
  g.font = '400 28px "Inter", sans-serif';
  g.fillStyle = 'rgba(255,255,255,0.7)';
  g.fillText(`Clinics in Srinagar`, 80, footerY + 110);

  g.textAlign = 'right';
  g.font = '400 28px "Inter", sans-serif';
  g.fillStyle = 'rgba(255,255,255,0.8)';
  g.fillText('hello@qlinik.in', W - 80, footerY + 70);

  // Instagram icon + handle
  const igText = '@qlinik.in';
  const igTextW = g.measureText(igText).width;
  const igIconSize = 24;
  const igGap = 10;
  const igX = W - 80 - igTextW - igGap - igIconSize;
  const igY = footerY + 102;
  // Instagram icon: rounded rect with circle and dot
  g.strokeStyle = 'rgba(255,255,255,0.8)';
  g.lineWidth = 2;
  g.beginPath();
  g.roundRect(igX, igY, igIconSize, igIconSize, 6);
  g.stroke();
  g.beginPath();
  g.arc(igX + igIconSize / 2, igY + igIconSize / 2, 7, 0, Math.PI * 2);
  g.stroke();
  g.fillStyle = 'rgba(255,255,255,0.8)';
  g.beginPath();
  g.arc(igX + igIconSize - 5, igY + 5, 2.5, 0, Math.PI * 2);
  g.fill();
  g.fillText(igText, W - 80, footerY + 110);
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
