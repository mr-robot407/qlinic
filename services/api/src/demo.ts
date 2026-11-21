import type { Clinic } from './domain/types.js';

/** Example clinic used by the local dev server and as a template for real clinics. */
export const DEMO_CLINIC: Clinic = {
  id: 'demo-clinic',
  slug: 'dr-sameer-wani',
  doctorName: 'Dr. Sameer Wani',
  specialty: 'Paediatrician · MD',
  area: 'Karan Nagar, Srinagar',
  room: 'Room 2',
  sessionLabel: 'Evening OPD · 4:00–8:00 PM',
  avgMinutes: 6,
  onlineCap: 20,
  bookingOpensAt: '00:00',
  bookingClosesAt: '23:59',
  alertAhead: 3,
  timezone: 'Asia/Kolkata',
  address: 'Near SMHS Hospital, Karan Nagar, Srinagar',
  phone: '0194 245 0000',
};

export const DEMO_WALKINS = ['Zainab Rather', 'Mehvish Bhat', 'Irfan Mir', 'Saima Lone', 'Tariq Dar', 'Rubina Shah'];
