/**
 * Seeds 7-10 waiting patients for each demo clinic.
 *
 *   cd services/api
 *   TABLE_NAME=qlinic-prod AWS_PROFILE=qlinik AWS_REGION=ap-south-1 npx tsx scripts/seed-queue.ts
 */
import { DynamoRepo } from '../src/repo/dynamo.js';

const TABLE = process.env.TABLE_NAME;
if (!TABLE) throw new Error('TABLE_NAME required');

const repo = new DynamoRepo(TABLE);

const NAMES = [
  'Zainab Rather', 'Mehvish Bhat', 'Irfan Mir', 'Saima Lone', 'Tariq Dar',
  'Rubina Shah', 'Owais Wani', 'Sameera Qadri', 'Faisal Malik', 'Nusrat Bano',
  'Adil Rashid', 'Henna Farooq', 'Rayees Ahmad', 'Shazia Akhtar', 'Bilal Dar',
];

const DEMO_CLINICS = [
  'demo-1-1', 'demo-1-2', 'demo-1-3', 'demo-1-4',
  'demo-2-1', 'demo-2-2', 'demo-2-3',
  'demo-3-1', 'demo-3-2', 'demo-3-3',
];

function today() {
  return new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' });
}

function randomPhone() {
  return '+91' + (9000000000 + Math.floor(Math.random() * 999999999));
}

async function main() {
  const date = today();
  console.log(`Seeding queues for ${date}...\n`);

  for (const clinicId of DEMO_CLINICS) {
    const count = 7 + Math.floor(Math.random() * 4); // 7-10 patients
    const shuffled = [...NAMES].sort(() => Math.random() - 0.5).slice(0, count);

    // Get current snapshot to find next token number
    let snapshot = await repo.getSnapshot(clinicId, date);
    let nextNo = snapshot ? Math.max(...snapshot.tokens.map(t => t.no), 0) + 1 : 1;

    for (const name of shuffled) {
      await repo.issueToken({
        clinicId,
        date,
        no: nextNo++,
        name,
        phone: randomPhone(),
        source: 'walk-in',
        alertsOn: false,
      });
    }

    // Call first patient
    snapshot = await repo.getSnapshot(clinicId, date);
    if (snapshot && snapshot.tokens.length > 0) {
      const firstWaiting = snapshot.tokens.find(t => t.status === 'waiting');
      if (firstWaiting) {
        await repo.updateSnapshot(clinicId, date, { servingNo: firstWaiting.no });
        await repo.updateToken(clinicId, date, firstWaiting.no, { status: 'serving' });
      }
    }

    console.log(`  ${clinicId}: ${count} patients, now serving #1`);
  }

  console.log(`\nDone. ${DEMO_CLINICS.length} clinics seeded.`);
}

main().catch(e => { console.error(e); process.exit(1); });
