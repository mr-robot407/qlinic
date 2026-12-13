/**
 * Fixes corrupted session state by syncing servingNo with actual serving token.
 *
 *   cd services/api
 *   TABLE_NAME=qlinic-prod AWS_PROFILE=qlinik AWS_REGION=ap-south-1 npx tsx scripts/fix-sessions.ts
 */
import { DynamoDBDocumentClient, UpdateCommand } from '@aws-sdk/lib-dynamodb';
import { DynamoDBClient } from '@aws-sdk/client-dynamodb';
import { DynamoRepo } from '../src/repo/dynamo.js';

const TABLE = process.env.TABLE_NAME;
if (!TABLE) throw new Error('TABLE_NAME required');

const doc = DynamoDBDocumentClient.from(new DynamoDBClient({}));
const repo = new DynamoRepo(TABLE);

const DEMO_CLINICS = [
  'demo-1-1', 'demo-1-2', 'demo-1-3', 'demo-1-4',
  'demo-2-1', 'demo-2-2', 'demo-2-3',
  'demo-3-1', 'demo-3-2', 'demo-3-3',
];

function today() {
  return new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' });
}

async function main() {
  const date = today();
  const now = Date.now();
  console.log(`Fixing sessions for ${date}...\n`);

  for (const clinicId of DEMO_CLINICS) {
    const tokens = await repo.listTokens(clinicId, date);
    const serving = tokens.find((t) => t.status === 'serving');
    if (serving) {
      await doc.send(new UpdateCommand({
        TableName: TABLE,
        Key: { pk: 'CLINIC#' + clinicId, sk: 'SESSION#' + date },
        UpdateExpression: 'SET servingNo = :no, servingSince = :since, updatedAt = :now',
        ExpressionAttributeValues: { ':no': serving.no, ':since': serving.calledAt ?? now, ':now': now },
      }));
      console.log(`  ${clinicId}: synced servingNo to #${serving.no}`);
    } else {
      console.log(`  ${clinicId}: no serving token found`);
    }
  }
  console.log('\nDone.');
}

main().catch((e) => { console.error(e); process.exit(1); });
