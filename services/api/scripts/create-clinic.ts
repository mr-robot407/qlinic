/**
 * Adds a clinic and its receptionist login.
 *
 *   npx tsx scripts/create-clinic.ts clinic.json
 *
 * clinic.json (see scripts/clinic.example.json):
 *   { "table": "...", "userPoolId": "...", "clinic": { ...Clinic }, "staff": [{ "email": "...", "password": "..." }] }
 *
 * Uses your local AWS credentials (AWS_PROFILE / AWS_REGION).
 */
import {
  AdminCreateUserCommand,
  AdminSetUserPasswordCommand,
  AdminUpdateUserAttributesCommand,
  CognitoIdentityProviderClient,
  UsernameExistsException,
} from '@aws-sdk/client-cognito-identity-provider';
import { readFileSync } from 'node:fs';
import type { Clinic } from '../src/domain/types.js';
import { DynamoRepo } from '../src/repo/dynamo.js';

interface Input {
  table: string;
  userPoolId: string;
  clinic: Clinic;
  staff: { email: string; password: string }[];
}

const file = process.argv[2];
if (!file) {
  console.error('Usage: npx tsx scripts/create-clinic.ts <clinic.json>');
  process.exit(1);
}
const input = JSON.parse(readFileSync(file, 'utf8')) as Input;
const c = input.clinic;
if (!/^[a-z0-9-]{3,64}$/.test(c.slug)) throw new Error('slug must be 3–64 lowercase letters, digits or dashes');
if (!/^[a-z0-9-]{3,64}$/.test(c.id)) throw new Error('id must be 3–64 lowercase letters, digits or dashes');

const repo = new DynamoRepo(input.table);
const existing = await repo.getClinicBySlug(c.slug);
if (existing && existing.id !== c.id) throw new Error(`Slug "${c.slug}" already belongs to clinic ${existing.id}`);
await repo.putClinic({ ...c, timezone: c.timezone || 'Asia/Kolkata', alertAhead: c.alertAhead ?? 3 });
console.log(`Clinic saved: ${c.doctorName} → /c/${c.slug}`);

const cognito = new CognitoIdentityProviderClient({});
for (const s of input.staff ?? []) {
  const attrs = [
    { Name: 'email', Value: s.email },
    { Name: 'email_verified', Value: 'true' },
    { Name: 'custom:clinicId', Value: c.id },
  ];
  try {
    await cognito.send(
      new AdminCreateUserCommand({ UserPoolId: input.userPoolId, Username: s.email, UserAttributes: attrs, MessageAction: 'SUPPRESS' }),
    );
  } catch (e) {
    if (!(e instanceof UsernameExistsException)) throw e;
    await cognito.send(
      new AdminUpdateUserAttributesCommand({ UserPoolId: input.userPoolId, Username: s.email, UserAttributes: attrs }),
    );
  }
  await cognito.send(
    new AdminSetUserPasswordCommand({ UserPoolId: input.userPoolId, Username: s.email, Password: s.password, Permanent: true }),
  );
  console.log(`Staff login ready: ${s.email}`);
}
