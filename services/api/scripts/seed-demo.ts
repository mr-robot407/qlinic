/**
 * Seeds demo clinics so the directory and queue can be shown working.
 *
 * This is INVENTED data. Every row is labelled "Demo" in the area field, which the
 * directory renders next to the doctor's name, the slugs start with "demo-" so the web
 * app marks those pages noindex, and no street address or phone number is filled in:
 * a plausible-looking one could belong to a real practice or ring a real person.
 * Replace these with real clinics before telling anyone the directory is live.
 *
 *   cd services/api
 *   TABLE_NAME=qlinic-prod AWS_PROFILE=qlinik AWS_REGION=ap-south-1 npx tsx scripts/seed-demo.ts
 *
 * Writes are idempotent: re-running overwrites the same ids.
 */
import type { Clinic } from '../src/domain/types.js';
import { DynamoRepo } from '../src/repo/dynamo.js';

type Doctor = { name: string; specialty: string; room: string; avgMinutes: number; onlineCap: number };
type Site = { clinic: string; locality: string; doctors: Doctor[] };

// Three sites, ten doctors. One Clinic record per doctor: a clinic in this data model is
// one doctor's queue, so doctors at the same site share a name and locality.
const SITES: Site[] = [
  {
    clinic: 'City Care Polyclinic',
    locality: 'Lal Chowk, Srinagar',
    doctors: [
      { name: 'Dr. Imran Qureshi', specialty: 'General Physician · MBBS', room: 'Room 1', avgMinutes: 6, onlineCap: 24 },
      { name: 'Dr. Saba Andrabi', specialty: 'Paediatrician · MD', room: 'Room 2', avgMinutes: 7, onlineCap: 20 },
      { name: 'Dr. Feroz Malik', specialty: 'Dermatologist · MD', room: 'Room 3', avgMinutes: 5, onlineCap: 18 },
      { name: 'Dr. Henna Rashid', specialty: 'Gynaecologist · MS', room: 'Room 4', avgMinutes: 10, onlineCap: 14 },
    ],
  },
  {
    clinic: 'Dal View Medical Centre',
    locality: 'Rajbagh, Srinagar',
    doctors: [
      { name: 'Dr. Owais Beigh', specialty: 'Orthopaedic Surgeon · MS', room: 'Room 1', avgMinutes: 9, onlineCap: 16 },
      { name: 'Dr. Mehreen Shora', specialty: 'ENT Specialist · MS', room: 'Room 2', avgMinutes: 6, onlineCap: 20 },
      { name: 'Dr. Aadil Hamdani', specialty: 'Cardiologist · DM', room: 'Room 3', avgMinutes: 12, onlineCap: 12 },
    ],
  },
  {
    clinic: 'Zabarwan Family Clinic',
    locality: 'Nishat, Srinagar',
    doctors: [
      { name: 'Dr. Yasmeen Kaloo', specialty: 'General Physician · MBBS', room: 'Room 1', avgMinutes: 6, onlineCap: 22 },
      { name: 'Dr. Tanveer Wagay', specialty: 'Dentist · BDS', room: 'Room 2', avgMinutes: 15, onlineCap: 10 },
      { name: 'Dr. Rafiya Gilkar', specialty: 'Ophthalmologist · MS', room: 'Room 3', avgMinutes: 8, onlineCap: 18 },
    ],
  },
];

const slugify = (name: string) =>
  'demo-' + name.replace(/^Dr\.\s*/i, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

const clinics: Clinic[] = SITES.flatMap((site, s) =>
  site.doctors.map((d, i): Clinic => ({
    id: `demo-${s + 1}-${i + 1}`,
    slug: slugify(d.name),
    doctorName: d.name,
    specialty: d.specialty,
    // The directory shows "<specialty> · <area>", so the label is visible on every row.
    area: `Demo · ${site.clinic}, ${site.locality}`,
    room: d.room,
    sessionLabel: 'Demo OPD · open all day',
    avgMinutes: d.avgMinutes,
    onlineCap: d.onlineCap,
    // Wide on purpose: a demo should be bookable whenever it is shown.
    bookingOpensAt: '00:00',
    bookingClosesAt: '23:59',
    alertAhead: 3,
    timezone: 'Asia/Kolkata',
    // address and phone deliberately omitted: see the note at the top of this file.
  })),
);

async function main() {
  const table = process.env.TABLE_NAME;
  if (!table) throw new Error('TABLE_NAME is required');
  const repo = new DynamoRepo(table);
  for (const c of clinics) {
    await repo.putClinic(c);
    console.log(`  seeded ${c.slug.padEnd(26)} ${c.doctorName}`);
  }
  console.log(`\n${clinics.length} demo doctors across ${SITES.length} sites written to ${table}.`);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
