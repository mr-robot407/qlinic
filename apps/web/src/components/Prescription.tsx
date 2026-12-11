import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import type { PublicClinic, StaffToken } from '../lib/types';

/**
 * Prescription sheet for one patient: letterhead, patient details, and blank space the
 * clinician writes in. It prints through the browser, so the OS dialog offers both the
 * clinic's printer and "Save as PDF" from one button.
 *
 * It deliberately generates no clinical content, and age is typed here rather than stored:
 * walk-in tokens never pass through the booking form, so the field has to be editable
 * anyway, and nothing extra about a patient ends up in the database.
 */
export function Prescription(props: { clinic: PublicClinic; token: StaffToken; onClose: () => void }) {
  const { clinic, token, onClose } = props;
  const [age, setAge] = useState('');
  const [sex, setSex] = useState('');

  // Printing hides #root and shows this sheet, so it has to be a sibling of #root.
  useEffect(() => {
    document.body.classList.add('rx-open');
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => {
      document.body.classList.remove('rx-open');
      window.removeEventListener('keydown', onKey);
    };
  }, [onClose]);

  const today = new Date().toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' });

  return createPortal(
    <div className="rx-backdrop" onClick={(e) => e.target === e.currentTarget && onClose()}>
      <div className="rx-sheet" role="dialog" aria-modal="true" aria-label={`Prescription for ${token.name}`}>
        <div className="rx-controls no-print">
          <label htmlFor="rx-age">Age</label>
          <input id="rx-age" className="input" inputMode="numeric" maxLength={3} placeholder="e.g. 34" value={age} onChange={(e) => setAge(e.target.value.replace(/\D/g, ''))} autoFocus />
          <label htmlFor="rx-sex">Sex</label>
          <select id="rx-sex" className="input" value={sex} onChange={(e) => setSex(e.target.value)}>
            <option value="">—</option>
            <option value="F">F</option>
            <option value="M">M</option>
            <option value="Other">Other</option>
          </select>
          <button type="button" className="btn primary" onClick={() => window.print()}>Print</button>
          <button type="button" className="btn" onClick={onClose}>Close</button>
        </div>

        <div className="rx-paper">
          <header className="rx-head">
            <div>
              <h2>{clinic.doctorName}</h2>
              <p>{clinic.specialty}</p>
              <p className="rx-muted">{clinic.area}{clinic.room ? ` · ${clinic.room}` : ''}</p>
            </div>
            <div className="rx-regn">
              {/* Indian prescriptions carry the prescriber's council registration number.
                  Left blank on purpose: it is the clinician's own number to stamp or fill. */}
              <span className="rx-muted">Regn. No.</span>
              <span className="rx-rule" />
            </div>
          </header>

          <dl className="rx-fields">
            <div><dt>Patient</dt><dd>{token.name}</dd></div>
            <div><dt>Age / Sex</dt><dd>{age || '—'}{sex ? ` / ${sex}` : ''}</dd></div>
            <div><dt>Token</dt><dd>{token.no}</dd></div>
            <div><dt>Date</dt><dd>{today}</dd></div>
          </dl>

          <p className="rx-symbol" aria-hidden>℞</p>
          <div className="rx-lines" aria-hidden>
            {Array.from({ length: 12 }, (_, i) => <span key={i} />)}
          </div>

          <footer className="rx-foot">
            <div><span className="rx-rule" /><span className="rx-muted">Signature</span></div>
          </footer>
        </div>
      </div>
    </div>,
    document.body,
  );
}
