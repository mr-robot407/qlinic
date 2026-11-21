import { DynamoDBClient } from '@aws-sdk/client-dynamodb';
import {
  DeleteCommand,
  DynamoDBDocumentClient,
  GetCommand,
  PutCommand,
  QueryCommand,
  TransactWriteCommand,
  UpdateCommand,
  type QueryCommandOutput,
} from '@aws-sdk/lib-dynamodb';
import type { Clinic, Lead, Session, Token } from '../domain/types.js';
import { errors, type AdvanceInput, type ClinicSettings, type IssueTokenInput, type Repo, type TokenPatch, type UndoInput } from './types.js';

/*
 * Single-table layout
 *   CLINIC#<id>          META                 clinic profile and settings
 *   SLUG#<slug>          META                 slug -> clinicId
 *   DIRECTORY            CLINIC#<id>          public directory entry -> clinicId
 *   LEAD                 <createdAt>#<id>     "set up my clinic" requests from /clinics
 *   CLINIC#<id>          SESSION#<date>       daily counters (lastNo, servingNo, onlineUsed, seen, paused)
 *   DAY#<id>#<date>      TOKEN#<000001>       one item per token
 *   DAY#<id>#<date>      PHONE#<e164>         one-token-per-phone lock -> tokenNo
 *   CHAN#<channel>       CONN#<connectionId>  WebSocket subscribers (TTL)
 *   CONN#<connectionId>  META                 reverse lookup for $disconnect (TTL)
 */
const clinicPk = (id: string) => `CLINIC#${id}`;
const dayPk = (id: string, date: string) => `DAY#${id}#${date}`;
const tokenSk = (no: number) => `TOKEN#${String(no).padStart(6, '0')}`;

const isConditionFailure = (e: unknown) =>
  e instanceof Error && (e.name === 'ConditionalCheckFailedException' || e.name === 'TransactionCanceledException');

function strip<T>(item: Record<string, unknown> | undefined): T | null {
  if (!item) return null;
  const { pk: _pk, sk: _sk, expiresAt: _ttl, type: _type, ...rest } = item;
  return rest as T;
}

export class DynamoRepo implements Repo {
  private doc: DynamoDBDocumentClient;

  constructor(private readonly table: string, client = new DynamoDBClient({})) {
    this.doc = DynamoDBDocumentClient.from(client, { marshallOptions: { removeUndefinedValues: true } });
  }

  async getClinic(id: string) {
    const r = await this.doc.send(new GetCommand({ TableName: this.table, Key: { pk: clinicPk(id), sk: 'META' } }));
    return strip<Clinic>(r.Item);
  }

  async getClinicBySlug(slug: string) {
    const r = await this.doc.send(new GetCommand({ TableName: this.table, Key: { pk: `SLUG#${slug}`, sk: 'META' } }));
    const id = r.Item?.clinicId as string | undefined;
    return id ? this.getClinic(id) : null;
  }

  async saveLead(lead: Lead) {
    await this.doc.send(
      new PutCommand({ TableName: this.table, Item: { pk: 'LEAD', sk: `${lead.createdAt}#${lead.id}`, type: 'lead', ...lead } }),
    );
  }

  // shortcut: one Query + one Get per clinic; switch to BatchGet (100 per call) past ~50 clinics
  async listClinics() {
    const ids: string[] = [];
    let start: Record<string, unknown> | undefined;
    do {
      const r: QueryCommandOutput = await this.doc.send(
        new QueryCommand({
          TableName: this.table,
          KeyConditionExpression: 'pk = :p',
          ExpressionAttributeValues: { ':p': 'DIRECTORY' },
          ExclusiveStartKey: start,
        }),
      );
      for (const i of r.Items ?? []) ids.push(i.clinicId as string);
      start = r.LastEvaluatedKey;
    } while (start);
    const clinics = await Promise.all(ids.map((id) => this.getClinic(id)));
    return clinics.filter((c): c is Clinic => c !== null);
  }

  async putClinic(clinic: Clinic) {
    await this.doc.send(
      new TransactWriteCommand({
        TransactItems: [
          { Put: { TableName: this.table, Item: { pk: clinicPk(clinic.id), sk: 'META', type: 'clinic', ...clinic } } },
          { Put: { TableName: this.table, Item: { pk: `SLUG#${clinic.slug}`, sk: 'META', type: 'slug', clinicId: clinic.id } } },
          { Put: { TableName: this.table, Item: { pk: 'DIRECTORY', sk: clinicPk(clinic.id), type: 'directory', clinicId: clinic.id } } },
        ],
      }),
    );
  }

  async updateClinicSettings(id: string, patch: ClinicSettings) {
    const entries = Object.entries(patch).filter(([, v]) => v !== undefined);
    if (!entries.length) {
      const c = await this.getClinic(id);
      if (!c) throw errors.notFound('Clinic');
      return c;
    }
    const r = await this.doc.send(
      new UpdateCommand({
        TableName: this.table,
        Key: { pk: clinicPk(id), sk: 'META' },
        UpdateExpression: 'SET ' + entries.map(([k]) => `#${k} = :${k}`).join(', '),
        ExpressionAttributeNames: Object.fromEntries(entries.map(([k]) => [`#${k}`, k])),
        ExpressionAttributeValues: Object.fromEntries(entries.map(([k, v]) => [`:${k}`, v])),
        ConditionExpression: 'attribute_exists(pk)',
        ReturnValues: 'ALL_NEW',
      }),
    );
    return strip<Clinic>(r.Attributes)!;
  }

  async ensureSession(clinicId: string, date: string, now: number): Promise<Session> {
    const fresh: Session = {
      clinicId,
      date,
      lastNo: 0,
      servingNo: null,
      servingSince: null,
      onlineUsed: 0,
      seen: 0,
      paused: false,
      updatedAt: now,
    };
    try {
      await this.doc.send(
        new PutCommand({
          TableName: this.table,
          Item: { pk: clinicPk(clinicId), sk: `SESSION#${date}`, type: 'session', ...fresh },
          ConditionExpression: 'attribute_not_exists(pk)',
        }),
      );
      return fresh;
    } catch (e) {
      if (!isConditionFailure(e)) throw e;
    }
    const r = await this.doc.send(
      new GetCommand({ TableName: this.table, Key: { pk: clinicPk(clinicId), sk: `SESSION#${date}` }, ConsistentRead: true }),
    );
    return strip<Session>(r.Item)!;
  }

  async listTokens(clinicId: string, date: string) {
    const items: Token[] = [];
    let start: Record<string, unknown> | undefined;
    do {
      const r: QueryCommandOutput = await this.doc.send(
        new QueryCommand({
          TableName: this.table,
          KeyConditionExpression: 'pk = :pk AND begins_with(sk, :prefix)',
          ExpressionAttributeValues: { ':pk': dayPk(clinicId, date), ':prefix': 'TOKEN#' },
          ConsistentRead: true,
          ExclusiveStartKey: start,
        }),
      );
      for (const it of r.Items ?? []) items.push(strip<Token>(it)!);
      start = r.LastEvaluatedKey;
    } while (start);
    return items;
  }

  async findTokenByPhone(clinicId: string, date: string, phone: string) {
    const lock = await this.doc.send(
      new GetCommand({ TableName: this.table, Key: { pk: dayPk(clinicId, date), sk: `PHONE#${phone}` }, ConsistentRead: true }),
    );
    const no = lock.Item?.tokenNo as number | undefined;
    if (!no) return null;
    const r = await this.doc.send(
      new GetCommand({ TableName: this.table, Key: { pk: dayPk(clinicId, date), sk: tokenSk(no) }, ConsistentRead: true }),
    );
    return strip<Token>(r.Item);
  }

  async issueToken(input: IssueTokenInput): Promise<Token> {
    const pk = dayPk(input.clinicId, input.date);
    await this.ensureSession(input.clinicId, input.date, input.now);

    // 1. Claim the phone number (one token per phone per day).
    if (input.phone) {
      try {
        await this.doc.send(
          new PutCommand({
            TableName: this.table,
            Item: { pk, sk: `PHONE#${input.phone}`, type: 'phone', tokenNo: 0, createdAt: input.now },
            ConditionExpression: 'attribute_not_exists(pk)',
          }),
        );
      } catch (e) {
        if (!isConditionFailure(e)) throw e;
        const existing = await this.findTokenByPhone(input.clinicId, input.date, input.phone);
        throw errors.duplicatePhone(existing?.no ?? 0);
      }
    }

    // 2. Take the next number from the session counter.
    let no: number;
    try {
      const online = input.src === 'online';
      const r = await this.doc.send(
        new UpdateCommand({
          TableName: this.table,
          Key: { pk: clinicPk(input.clinicId), sk: `SESSION#${input.date}` },
          UpdateExpression: online
            ? 'SET lastNo = lastNo + :one, onlineUsed = onlineUsed + :one, updatedAt = :now'
            : 'SET lastNo = lastNo + :one, updatedAt = :now',
          ConditionExpression: online ? 'onlineUsed < :cap' : 'attribute_exists(pk)',
          ExpressionAttributeValues: online
            ? { ':one': 1, ':now': input.now, ':cap': input.onlineCap }
            : { ':one': 1, ':now': input.now },
          ReturnValues: 'UPDATED_NEW',
        }),
      );
      no = r.Attributes?.lastNo as number;
    } catch (e) {
      if (input.phone) await this.releasePhone(input.clinicId, input.date, input.phone);
      if (isConditionFailure(e)) throw errors.onlineFull();
      throw e;
    }

    // 3. Write the token and point the phone lock at it.
    const token: Token = {
      clinicId: input.clinicId,
      date: input.date,
      no,
      name: input.name,
      src: input.src,
      status: 'waiting',
      createdAt: input.now,
      ...(input.phone ? { phone: input.phone } : {}),
    };
    const writes: NonNullable<ConstructorParameters<typeof TransactWriteCommand>[0]['TransactItems']> = [
      { Put: { TableName: this.table, Item: { pk, sk: tokenSk(no), type: 'token', ...token } } },
    ];
    if (input.phone) {
      writes.push({
        Update: {
          TableName: this.table,
          Key: { pk, sk: `PHONE#${input.phone}` },
          UpdateExpression: 'SET tokenNo = :no',
          ExpressionAttributeValues: { ':no': no },
        },
      });
    }
    await this.doc.send(new TransactWriteCommand({ TransactItems: writes }));
    return token;
  }

  async advance(input: AdvanceInput) {
    const pk = dayPk(input.clinicId, input.date);
    const sessionUpdate = {
      TableName: this.table,
      Key: { pk: clinicPk(input.clinicId), sk: `SESSION#${input.date}` },
      UpdateExpression:
        'SET servingNo = :to, servingSince = :since, updatedAt = :now' +
        (input.fromNo !== null && input.outcome === 'done' ? ', seen = seen + :one' : ''),
      ConditionExpression: input.fromNo === null ? 'attribute_type(servingNo, :nullType)' : 'servingNo = :from',
      ExpressionAttributeValues: {
        ':to': input.toNo,
        ':since': input.toNo !== null ? input.now : null,
        ':now': input.now,
        ...(input.fromNo !== null && input.outcome === 'done' ? { ':one': 1 } : {}),
        ...(input.fromNo === null ? { ':nullType': 'NULL' } : { ':from': input.fromNo }),
      },
    };
    const items: NonNullable<ConstructorParameters<typeof TransactWriteCommand>[0]['TransactItems']> = [
      { Update: sessionUpdate },
    ];
    if (input.fromNo !== null) {
      items.push({
        Update: {
          TableName: this.table,
          Key: { pk, sk: tokenSk(input.fromNo) },
          UpdateExpression: 'SET #s = :outcome, finishedAt = :now',
          ConditionExpression: '#s = :serving',
          ExpressionAttributeNames: { '#s': 'status' },
          ExpressionAttributeValues: { ':outcome': input.outcome, ':now': input.now, ':serving': 'serving' },
        },
      });
    }
    if (input.toNo !== null) {
      items.push({
        Update: {
          TableName: this.table,
          Key: { pk, sk: tokenSk(input.toNo) },
          UpdateExpression: 'SET #s = :serving, calledAt = :now',
          ConditionExpression: '#s = :waiting',
          ExpressionAttributeNames: { '#s': 'status' },
          ExpressionAttributeValues: { ':serving': 'serving', ':waiting': 'waiting', ':now': input.now },
        },
      });
    }
    try {
      await this.doc.send(new TransactWriteCommand({ TransactItems: items }));
    } catch (e) {
      if (isConditionFailure(e)) throw errors.conflict();
      throw e;
    }
  }

  async undoAdvance(input: UndoInput) {
    const pk = dayPk(input.clinicId, input.date);
    const wasDone = input.backNo !== null && input.backWasDone;
    const items: NonNullable<ConstructorParameters<typeof TransactWriteCommand>[0]['TransactItems']> = [
      {
        Update: {
          TableName: this.table,
          Key: { pk: clinicPk(input.clinicId), sk: `SESSION#${input.date}` },
          UpdateExpression: 'SET servingNo = :back, servingSince = :since, updatedAt = :now' + (wasDone ? ', seen = seen - :one' : ''),
          ConditionExpression: input.servingNo === null ? 'attribute_type(servingNo, :nullType)' : 'servingNo = :cur',
          ExpressionAttributeValues: {
            ':back': input.backNo,
            ':since': input.backNo !== null ? input.backCalledAt : null,
            ':now': input.now,
            ...(wasDone ? { ':one': 1 } : {}),
            ...(input.servingNo === null ? { ':nullType': 'NULL' } : { ':cur': input.servingNo }),
          },
        },
      },
    ];
    if (input.servingNo !== null) {
      items.push({
        Update: {
          TableName: this.table,
          Key: { pk, sk: tokenSk(input.servingNo) },
          UpdateExpression: 'SET #s = :waiting, alertedTurn = :no REMOVE calledAt',
          ConditionExpression: '#s = :serving',
          ExpressionAttributeNames: { '#s': 'status' },
          ExpressionAttributeValues: { ':waiting': 'waiting', ':serving': 'serving', ':no': false },
        },
      });
    }
    if (input.backNo !== null) {
      items.push({
        Update: {
          TableName: this.table,
          Key: { pk, sk: tokenSk(input.backNo) },
          UpdateExpression: 'SET #s = :serving REMOVE finishedAt',
          ConditionExpression: '#s = :prev',
          ExpressionAttributeNames: { '#s': 'status' },
          ExpressionAttributeValues: { ':serving': 'serving', ':prev': input.backWasDone ? 'done' : 'noshow' },
        },
      });
    }
    try {
      await this.doc.send(new TransactWriteCommand({ TransactItems: items }));
    } catch (e) {
      if (isConditionFailure(e)) throw errors.conflict();
      throw e;
    }
  }

  async setPaused(clinicId: string, date: string, paused: boolean, now: number) {
    await this.ensureSession(clinicId, date, now);
    await this.doc.send(
      new UpdateCommand({
        TableName: this.table,
        Key: { pk: clinicPk(clinicId), sk: `SESSION#${date}` },
        UpdateExpression: 'SET paused = :p, updatedAt = :now',
        ExpressionAttributeValues: { ':p': paused, ':now': now },
      }),
    );
  }

  async updateToken(clinicId: string, date: string, no: number, patch: TokenPatch) {
    const all = Object.entries(patch).filter(([, v]) => v !== undefined);
    if (!all.length) return;
    const entries = all.filter(([, v]) => v !== null);
    const removed = all.filter(([, v]) => v === null).map(([k]) => `#${k}`);
    try {
      await this.doc.send(
        new UpdateCommand({
          TableName: this.table,
          Key: { pk: dayPk(clinicId, date), sk: tokenSk(no) },
          UpdateExpression:
            (entries.length ? 'SET ' + entries.map(([k]) => `#${k} = :${k}`).join(', ') : '') +
            (removed.length ? ' REMOVE ' + removed.join(', ') : ''),
          ExpressionAttributeNames: Object.fromEntries(all.map(([k]) => [`#${k}`, k])),
          ...(entries.length ? { ExpressionAttributeValues: Object.fromEntries(entries.map(([k, v]) => [`:${k}`, v])) } : {}),
          ConditionExpression: 'attribute_exists(pk)',
        }),
      );
    } catch (e) {
      if (isConditionFailure(e)) throw errors.notFound('Token');
      throw e;
    }
    if (patch.status) {
      await this.doc.send(
        new UpdateCommand({
          TableName: this.table,
          Key: { pk: clinicPk(clinicId), sk: `SESSION#${date}` },
          UpdateExpression: 'SET updatedAt = :now',
          ExpressionAttributeValues: { ':now': Date.now() },
        }),
      );
    }
  }

  async releasePhone(clinicId: string, date: string, phone: string) {
    await this.doc.send(new DeleteCommand({ TableName: this.table, Key: { pk: dayPk(clinicId, date), sk: `PHONE#${phone}` } }));
  }

  async addConnection(channel: string, connectionId: string, ttlSeconds: number) {
    const expiresAt = Math.floor(Date.now() / 1000) + ttlSeconds;
    await this.doc.send(
      new TransactWriteCommand({
        TransactItems: [
          { Put: { TableName: this.table, Item: { pk: `CHAN#${channel}`, sk: `CONN#${connectionId}`, type: 'conn', expiresAt } } },
          { Put: { TableName: this.table, Item: { pk: `CONN#${connectionId}`, sk: 'META', type: 'conn', channel, expiresAt } } },
        ],
      }),
    );
  }

  async removeConnection(connectionId: string) {
    const r = await this.doc.send(new GetCommand({ TableName: this.table, Key: { pk: `CONN#${connectionId}`, sk: 'META' } }));
    const channel = r.Item?.channel as string | undefined;
    await this.doc.send(new DeleteCommand({ TableName: this.table, Key: { pk: `CONN#${connectionId}`, sk: 'META' } }));
    if (channel) {
      await this.doc.send(
        new DeleteCommand({ TableName: this.table, Key: { pk: `CHAN#${channel}`, sk: `CONN#${connectionId}` } }),
      );
    }
  }

  async listConnections(channel: string) {
    const ids: string[] = [];
    let start: Record<string, unknown> | undefined;
    do {
      const r: QueryCommandOutput = await this.doc.send(
        new QueryCommand({
          TableName: this.table,
          KeyConditionExpression: 'pk = :pk',
          ExpressionAttributeValues: { ':pk': `CHAN#${channel}` },
          ExclusiveStartKey: start,
        }),
      );
      for (const it of r.Items ?? []) ids.push(String(it.sk).slice('CONN#'.length));
      start = r.LastEvaluatedKey;
    } while (start);
    return ids;
  }
}
