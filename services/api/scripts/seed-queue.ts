/**
 * Seeds 7-10 waiting patients for each demo clinic.
 *
 *   cd services/api
 *   TABLE_NAME=qlinic-prod AWS_PROFILE=qlinik AWS_REGION=ap-south-1 npx tsx scripts/seed-queue.ts
 */
import { DynamoRepo } from '../src/repo/dynamo.js';
import type { TokenSource } from '../src/domain/types.js';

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
  const now = Date.now();
  console.log(`Seeding queues for ${date}...\n`);

  for (const clinicId of DEMO_CLINICS) {
    const count = 7 + Math.floor(Math.random() * 4); // 7-10 patients
    const shuffled = [...NAMES].sort(() => Math.random() - 0.5).slice(0, count);

    for (const name of shuffled) {
      const src: TokenSource = 'walkin';
      try {
        await repo.issueToken({
          clinicId,
          date,
          name,
          src,
          phone: randomPhone(),
          onlineCap: 0,
          now,
        });
      } catch (e) {
        // Duplicate phone, continue
      }
    }

    // Call first patient using proper advance flow
    const tokens = await repo.listTokens(clinicId, date);
    const firstWaiting = tokens.find((t) => t.status === 'waiting');
    if (firstWaiting) {
      await repo.advance({
        clinicId,
        date,
        fromNo: null,
        toNo: firstWaiting.no,
        outcome: 'done',
        now,
      });
    }

    console.log(`  ${clinicId}: ${tokens.length} patients, now serving #${firstWaiting?.no ?? '-'}`);
  }

  console.log(`\nDone. ${DEMO_CLINICS.length} clinics seeded.`);
}

main().catch((e) => { console.error(e); process.exit(1); });
