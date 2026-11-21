export type TokenStatus = 'waiting' | 'serving' | 'done' | 'noshow' | 'cancelled';

export interface PublicClinic {
  slug: string;
  doctorName: string;
  specialty: string;
  area: string;
  room: string;
  sessionLabel: string;
  bookingOpensAt: string;
  bookingClosesAt: string;
  alertAhead: number;
  onlineCap: number;
  address?: string;
  phone?: string;
}

export interface Snapshot {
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

export interface PatientToken {
  no: number;
  name: string;
  status: TokenStatus;
  createdAt: number;
  calledAt?: number;
  alertsOn: boolean;
  ahead: number | null;
  expectedAt: number | null;
}

export interface StaffToken {
  no: number;
  name: string;
  src: 'online' | 'walkin';
  status: TokenStatus;
  phoneLast4?: string;
  createdAt: number;
  calledAt?: number;
  finishedAt?: number;
  expectedAt?: number;
}

export interface StaffQueue {
  clinic: PublicClinic & { id: string; avgMinutes: number };
  session: { seen: number; paused: boolean; onlineUsed: number; lastNo: number; servingNo: number | null };
  snapshot: Snapshot;
  tokens: StaffToken[];
  issued?: { no: number; name: string };
}
