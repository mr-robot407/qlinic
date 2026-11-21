export type TokenSource = 'online' | 'walkin';
export type TokenStatus = 'waiting' | 'serving' | 'done' | 'noshow' | 'cancelled';

export interface Clinic {
  id: string;
  slug: string;
  doctorName: string;
  specialty: string;
  area: string;
  room: string;
  /** Shown to patients, e.g. "Evening OPD · 4:00–8:00 PM" */
  sessionLabel: string;
  /** Fallback minutes per patient until enough real consultations are measured */
  avgMinutes: number;
  /** Maximum online tokens per day; the rest are walk-ins at the desk */
  onlineCap: number;
  /** Online booking window in clinic local time, "HH:MM" 24h */
  bookingOpensAt: string;
  bookingClosesAt: string;
  /** Send the "leave now" alert when this many patients are ahead */
  alertAhead: number;
  timezone: string;
  /** Street address patients can find on a map; optional */
  address?: string;
  /** Clinic desk phone, as the clinic writes it; optional */
  phone?: string;
}

export interface Session {
  clinicId: string;
  /** Clinic-local date, YYYY-MM-DD */
  date: string;
  /** Last token number issued (0 when none) */
  lastNo: number;
  servingNo: number | null;
  /** Epoch ms when the current patient was called in */
  servingSince: number | null;
  onlineUsed: number;
  seen: number;
  paused: boolean;
  updatedAt: number;
}

/** A clinic asking to be set up, from the contact form on /clinics. */
export interface Lead {
  id: string;
  name: string;
  clinic: string;
  /** E.164 Indian mobile */
  phone: string;
  area?: string;
  message?: string;
  createdAt: number;
}

export interface PushSubscriptionJSON {
  endpoint: string;
  keys: { p256dh: string; auth: string };
}

export interface Token {
  clinicId: string;
  date: string;
  no: number;
  name: string;
  src: TokenSource;
  status: TokenStatus;
  /** E.164, only for online bookings */
  phone?: string;
  createdAt: number;
  calledAt?: number;
  finishedAt?: number;
  push?: PushSubscriptionJSON;
  alertedNear?: boolean;
  alertedTurn?: boolean;
}

/** Queue state that is safe to show anyone: token numbers only, no names or phones. */
export interface PublicSnapshot {
  clinicId: string;
  date: string;
  servingNo: number | null;
  servingSince: number | null;
  waiting: number[];
  paused: boolean;
  avgMinutes: number;
  onlineLeft: number;
  bookingOpen: boolean;
  updatedAt: number;
}
