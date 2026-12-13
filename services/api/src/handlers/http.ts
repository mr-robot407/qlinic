import { GetParameterCommand, SSMClient } from '@aws-sdk/client-ssm';
import type { APIGatewayProxyEventV2WithJWTAuthorizer, APIGatewayProxyResultV2 } from 'aws-lambda';
import { createApp } from '../app.js';
import { ProdAuth } from '../auth.js';
import { AwsNotifier, type VapidConfig } from '../notify.js';
import { DynamoRepo } from '../repo/dynamo.js';
import { QueueService } from '../service.js';

const env = (k: string, fallback?: string) => {
  const v = process.env[k] ?? fallback;
  if (v === undefined) throw new Error(`Missing env ${k}`);
  return v;
};

const repo = new DynamoRepo(env('TABLE_NAME'));
const ssm = new SSMClient({});

let vapidCache: Promise<VapidConfig | null> | null = null;
function loadVapid(): Promise<VapidConfig | null> {
  vapidCache ??= (async () => {
    const publicKey = process.env.VAPID_PUBLIC_KEY;
    const param = process.env.VAPID_PRIVATE_KEY_PARAM;
    if (!publicKey || !param) return null;
    const r = await ssm.send(new GetParameterCommand({ Name: param, WithDecryption: true }));
    const privateKey = r.Parameter?.Value;
    if (!privateKey) return null;
    return { publicKey, privateKey, subject: env('VAPID_SUBJECT', 'mailto:hello@qlinik.in') };
  })().catch((e) => {
    console.error('Could not load VAPID key', e);
    vapidCache = null;
    return null;
  });
  return vapidCache;
}

const notifier = new AwsNotifier(repo, process.env.WS_ENDPOINT, loadVapid, process.env.LEADS_TOPIC_ARN);
const service = new QueueService(repo, notifier, Date.now, env('APP_URL', 'https://qlinik.in'));
const app = createApp(service, new ProdAuth(env('FIREBASE_PROJECT_ID')), {
  vapidPublicKey: process.env.VAPID_PUBLIC_KEY ?? '',
});

export async function handler(event: APIGatewayProxyEventV2WithJWTAuthorizer): Promise<APIGatewayProxyResultV2> {
  const body = event.body && event.isBase64Encoded ? Buffer.from(event.body, 'base64').toString('utf8') : event.body;
  const res = await app({
    method: event.requestContext.http.method,
    path: event.rawPath,
    headers: event.headers ?? {},
    body,
    claims: event.requestContext.authorizer?.jwt?.claims as Record<string, unknown> | undefined,
  });
  return {
    statusCode: res.status,
    headers: { 'content-type': 'application/json', 'cache-control': 'no-store' },
    body: JSON.stringify(res.body),
  };
}
