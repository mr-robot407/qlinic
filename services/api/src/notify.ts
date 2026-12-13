import {
  ApiGatewayManagementApiClient,
  GoneException,
  PostToConnectionCommand,
} from '@aws-sdk/client-apigatewaymanagementapi';
import { PublishCommand, SNSClient } from '@aws-sdk/client-sns';
import webpush from 'web-push';
import type { PushSubscriptionJSON } from './domain/types.js';
import type { Repo } from './repo/types.js';

export interface PushPayload {
  title: string;
  body: string;
  url: string;
  tag: string;
}

export interface Notifier {
  /** Send a message to every live screen watching this clinic's queue today. */
  broadcast(channel: string, message: unknown): Promise<void>;
  /** Web push to one patient. Returns 'gone' when the browser unsubscribed. */
  push(subscription: PushSubscriptionJSON, payload: PushPayload): Promise<'ok' | 'gone' | 'failed'>;
  /** Tell the Qlinik team something happened, e.g. a clinic asked for a call back. */
  alertOps?(subject: string, body: string): Promise<void>;
}

export interface VapidConfig {
  publicKey: string;
  privateKey: string;
  subject: string;
}

async function sendWebPush(vapid: VapidConfig | null, sub: PushSubscriptionJSON, payload: PushPayload) {
  if (!vapid) return 'failed' as const;
  try {
    await webpush.sendNotification(sub, JSON.stringify(payload), {
      vapidDetails: vapid,
      TTL: 15 * 60,
      urgency: 'high',
    });
    return 'ok' as const;
  } catch (e) {
    const status = (e as { statusCode?: number }).statusCode;
    if (status === 404 || status === 410) return 'gone' as const;
    console.warn('web push failed', status, (e as Error).message);
    return 'failed' as const;
  }
}

/** AWS: API Gateway WebSocket broadcast + Web Push. */
export class AwsNotifier implements Notifier {
  private ws: ApiGatewayManagementApiClient | null;
  private sns: SNSClient | null;

  constructor(
    private readonly repo: Repo,
    wsEndpoint: string | undefined,
    private readonly vapid: () => Promise<VapidConfig | null>,
    private readonly opsTopicArn?: string,
  ) {
    this.ws = wsEndpoint ? new ApiGatewayManagementApiClient({ endpoint: wsEndpoint }) : null;
    this.sns = opsTopicArn ? new SNSClient({}) : null;
  }

  async alertOps(subject: string, body: string) {
    if (!this.sns || !this.opsTopicArn) return;
    // SNS caps Subject at 100 characters and rejects newlines in it.
    const Subject = subject.replace(/\s+/g, ' ').slice(0, 99);
    await this.sns.send(new PublishCommand({ TopicArn: this.opsTopicArn, Subject, Message: body }));
  }

  async broadcast(channel: string, message: unknown) {
    if (!this.ws) return;
    const ids = await this.repo.listConnections(channel);
    const data = new TextEncoder().encode(JSON.stringify(message));
    await Promise.all(
      ids.map(async (id) => {
        try {
          await this.ws!.send(new PostToConnectionCommand({ ConnectionId: id, Data: data }));
        } catch (e) {
          if (e instanceof GoneException || (e as Error).name === 'GoneException') {
            await this.repo.removeConnection(id);
          } else {
            console.warn('broadcast failed', id, (e as Error).message);
          }
        }
      }),
    );
  }

  async push(subscription: PushSubscriptionJSON, payload: PushPayload) {
    return sendWebPush(await this.vapid(), subscription, payload);
  }
}

/** Local development: logs pushes; screens use polling instead of WebSockets. */
export class LocalNotifier implements Notifier {
  public sent: { subscription: PushSubscriptionJSON; payload: PushPayload }[] = [];
  constructor(private readonly vapid: VapidConfig | null = null, private readonly quiet = false) {}

  async broadcast() {}

  async alertOps(subject: string, body: string) {
    if (!this.quiet) console.log(`[ops] ${subject}\n${body}`);
  }

  async push(subscription: PushSubscriptionJSON, payload: PushPayload) {
    this.sent.push({ subscription, payload });
    if (!this.quiet) console.log(`[push] ${payload.title} — ${payload.body}`);
    if (this.vapid && subscription.endpoint.startsWith('https://')) return sendWebPush(this.vapid, subscription, payload);
    return 'ok' as const;
  }
}
