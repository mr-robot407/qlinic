import type { Clinic, PushSubscriptionJSON, Session, Token, TokenSource, TokenStatus } from '../domain/types.js';

export class AppError extends Error {
  constructor(
    public readonly status: number,
    public readonly code: string,
    message: string,
    public readonly details?: Record<string, unknown>,
  ) {
    super(message);
  }
}

export const errors = {
  notFound: (what: string) => new AppError(404, 'not_found', `${what} not found`),
  duplicatePhone: (no: number) =>
    new AppError(409, 'duplicate_phone', 'This number already has a token today', { tokenNo: no }),
  onlineFull: () =>
    new AppError(409, 'online_full', 'Online tokens are full today. Please get a walk-in token at the clinic.'),
  bookingClosed: () => new AppError(409, 'booking_closed', 'Online booking is closed right now'),
  paused: () => new AppError(409, 'paused', 'The queue is paused'),
  conflict: () => new AppError(409, 'conflict', 'The queue changed. Refresh and try again.'),
  badRequest: (message: string) => new AppError(400, 'bad_request', message),
  unauthorized: () => new AppError(401, 'unauthorized', 'Sign in again to continue'),
  forbidden: () => new AppError(403, 'forbidden', 'You do not have access to this clinic'),
};

export interface IssueTokenInput {
  clinicId: string;
  date: string;
  name: string;
  src: TokenSource;
  phone?: string;
  onlineCap: number;
  now: number;
}

export interface AdvanceInput {
  clinicId: string;
  date: string;
  /** Token currently with the doctor (null when the room is empty) */
  fromNo: number | null;
  /** Token to call in next (null when nobody is waiting) */
  toNo: number | null;
  outcome: Extract<TokenStatus, 'done' | 'noshow'>;
  now: number;
}

export interface TokenPatch {
  status?: TokenStatus;
  push?: PushSubscriptionJSON;
  alertedNear?: boolean;
  alertedTurn?: boolean;
}

export interface Repo {
  getClinic(id: string): Promise<Clinic | null>;
  getClinicBySlug(slug: string): Promise<Clinic | null>;
  putClinic(clinic: Clinic): Promise<void>;
  updateClinicSettings(id: string, patch: Partial<Pick<Clinic, 'avgMinutes' | 'onlineCap'>>): Promise<Clinic>;

  /** Returns today's session, creating an empty one on first use. */
  ensureSession(clinicId: string, date: string, now: number): Promise<Session>;
  listTokens(clinicId: string, date: string): Promise<Token[]>;
  findTokenByPhone(clinicId: string, date: string, phone: string): Promise<Token | null>;

  /** Atomically issues the next token number. Throws duplicatePhone / onlineFull. */
  issueToken(input: IssueTokenInput): Promise<Token>;
  /** Atomically finishes the current patient and calls the next. Throws conflict if the queue moved. */
  advance(input: AdvanceInput): Promise<void>;
  setPaused(clinicId: string, date: string, paused: boolean, now: number): Promise<void>;
  updateToken(clinicId: string, date: string, no: number, patch: TokenPatch): Promise<void>;
  /** Frees the phone so the patient can book again after cancelling. */
  releasePhone(clinicId: string, date: string, phone: string): Promise<void>;

  addConnection(channel: string, connectionId: string, ttlSeconds: number): Promise<void>;
  removeConnection(connectionId: string): Promise<void>;
  listConnections(channel: string): Promise<string[]>;
}

export function channelFor(clinicId: string, date: string): string {
  return `${clinicId}#${date}`;
}
