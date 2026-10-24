import type { APIGatewayProxyResultV2, APIGatewayProxyWebsocketEventV2 } from 'aws-lambda';
import { localDate } from '../domain/time.js';
import { DynamoRepo } from '../repo/dynamo.js';
import { channelFor } from '../repo/types.js';

const repo = new DynamoRepo(process.env.TABLE_NAME!);
const CONNECTION_TTL_SECONDS = 4 * 60 * 60; // API Gateway closes WebSockets after 2 hours anyway

type WsEvent = APIGatewayProxyWebsocketEventV2 & { queryStringParameters?: Record<string, string | undefined> };

/**
 * Screens subscribe with wss://…?clinic=<slug>. They receive
 * { type: 'queue', snapshot } whenever that clinic's queue changes.
 * Messages carry token numbers only, never names or phone numbers.
 */
export async function handler(event: WsEvent): Promise<APIGatewayProxyResultV2> {
  const { routeKey, connectionId } = event.requestContext;
  try {
    if (routeKey === '$connect') {
      const slug = event.queryStringParameters?.clinic ?? '';
      if (!/^[a-z0-9-]{1,64}$/.test(slug)) return { statusCode: 400, body: 'clinic is required' };
      const clinic = await repo.getClinicBySlug(slug);
      if (!clinic) return { statusCode: 404, body: 'clinic not found' };
      const channel = channelFor(clinic.id, localDate(Date.now(), clinic.timezone));
      await repo.addConnection(channel, connectionId, CONNECTION_TTL_SECONDS);
      return { statusCode: 200, body: 'connected' };
    }
    if (routeKey === '$disconnect') {
      await repo.removeConnection(connectionId);
      return { statusCode: 200, body: 'bye' };
    }
    // $default: clients may send "ping" to keep idle connections open.
    return { statusCode: 200, body: 'ok' };
  } catch (e) {
    console.error('ws error', routeKey, e);
    return { statusCode: 500, body: 'error' };
  }
}
