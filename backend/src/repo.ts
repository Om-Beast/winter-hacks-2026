import { randomUUID } from 'node:crypto';
import type { AttributeValue } from '@aws-sdk/client-dynamodb';
import { DeleteCommand, GetCommand, PutCommand, QueryCommand, TransactWriteCommand, UpdateCommand } from '@aws-sdk/lib-dynamodb';
import { unmarshall } from '@aws-sdk/util-dynamodb';
import { db, retryOnContention, tableName } from './db.ts';
import { units, type CollectionPoint, type Pickup, type Person, type Shelter } from './domain.ts';
import { conflict, notFound } from './errors.ts';
import type { NeedsUpdate, NewPickup } from './validation.ts';

type Kind = 'PICKUP' | 'SHELTER' | 'POINT';
const key = (pk: Kind, sk: string) => ({ pk, sk });
const now = () => new Date().toISOString();

/** Strongly consistent, so a claim is visible to the very next read. */
async function list<T>(kind: Kind): Promise<T[]> {
  const out: T[] = [];
  let ExclusiveStartKey: Record<string, unknown> | undefined;
  do {
    const page = await db.send(new QueryCommand({
      TableName: tableName(), ConsistentRead: true, ExclusiveStartKey,
      KeyConditionExpression: 'pk = :pk', ExpressionAttributeValues: { ':pk': kind },
    }));
    for (const { pk: _pk, sk: _sk, ...rest } of page.Items ?? []) out.push(rest as T);
    ExclusiveStartKey = page.LastEvaluatedKey;
  } while (ExclusiveStartKey);
  return out;
}
async function get<T>(kind: Kind, id: string): Promise<T | undefined> {
  const { Item } = await db.send(new GetCommand({ TableName: tableName(), Key: key(kind, id), ConsistentRead: true }));
  if (!Item) return undefined;
  const { pk: _pk, sk: _sk, ...rest } = Item;
  return rest as T;
}

export const listPickups = () => list<Pickup>('PICKUP');
export const listShelters = () => list<Shelter>('SHELTER');
export const listPoints = () => list<CollectionPoint>('POINT');
export const getPickup = (id: string) => get<Pickup>('PICKUP', id);
export const getShelter = (id: string) => get<Shelter>('SHELTER', id);
export const getPoint = (id: string) => get<CollectionPoint>('POINT', id);

export async function createPickup(input: NewPickup & { shelterId: string }, place: string): Promise<Pickup> {
  const at = now();
  const pickup: Pickup = {
    ...input,
    id: `${at.replace(/\D/g, '').slice(0, 14)}-${randomUUID().slice(0, 8)}`,
    status: 'AVAILABLE', createdAt: at, blockedClaims: 0, version: 1,
    history: [{ at, type: 'CREATED', text: `${input.donor} donated ${units(input.quantity, input.item)} at ${place}` }],
  };
  await db.send(new PutCommand({
    TableName: tableName(),
    Item: { ...key('PICKUP', pickup.id), ...pickup },
    ConditionExpression: 'attribute_not_exists(pk)',
  }));
  return pickup;
}

/** Used by the race script to clean up after itself. The API never calls this and Lambda has no permission to. */
export async function removePickup(id: string): Promise<void> {
  await db.send(new DeleteCommand({ TableName: tableName(), Key: key('PICKUP', id) }));
}

/**
 * The atomic claim. One UpdateItem carries both the check and the write, so there is no gap between
 * "is it free?" and "it's mine" for a second volunteer to slip into. DynamoDB serialises writes to an
 * item: the first claim flips the status, every later one fails the condition and changes nothing.
 */
export async function claimPickup(id: string, by: Person): Promise<{ pickup: Pickup; replay: boolean }> {
  const at = now();
  try {
    const { Attributes } = await retryOnContention(() => db.send(new UpdateCommand({
      TableName: tableName(),
      Key: key('PICKUP', id),
      ConditionExpression: 'attribute_exists(pk) AND #status = :available',
      UpdateExpression:
        'SET #status = :claimed, #claimedBy = :by, #claimedAt = :at, #history = list_append(#history, :event) ADD #version :one',
      ExpressionAttributeNames: {
        '#status': 'status', '#claimedBy': 'claimedBy', '#claimedAt': 'claimedAt', '#history': 'history', '#version': 'version',
      },
      ExpressionAttributeValues: {
        ':available': 'AVAILABLE', ':claimed': 'CLAIMED', ':by': by, ':at': at, ':one': 1,
        ':event': [{ at, type: 'CLAIMED', text: `${by.name} claimed` }],
      },
      ReturnValues: 'ALL_NEW',
      // On failure DynamoDB hands back the item that beat us, so the 409 names the real winner.
      ReturnValuesOnConditionCheckFailure: 'ALL_OLD',
    })));
    return { pickup: Attributes as Pickup, replay: false };
  } catch (error) {
    const e = error as { name?: string; Item?: Record<string, AttributeValue> };
    if (e.name !== 'ConditionalCheckFailedException') throw error;
    if (!e.Item) throw notFound('That pickup');
    const current = unmarshall(e.Item) as Pickup;
    // A volunteer retrying after a dropped connection already won: tell them so instead of failing.
    if (current.status === 'CLAIMED' && current.claimedBy?.id === by.id) return { pickup: current, replay: true };
    await countBlockedClaim(id);
    throw conflict(
      current.status === 'COMPLETED' ? 'ALREADY_DELIVERED' : 'ALREADY_CLAIMED',
      current.status === 'COMPLETED'
        ? 'This pickup has already been delivered.'
        : `${current.claimedBy?.name ?? 'Another volunteer'} claimed this pickup first.`,
      { claimedBy: current.claimedBy, claimedAt: current.claimedAt },
    );
  }
}

/** A statistic only: never let it turn a correct 409 into a 500. */
async function countBlockedClaim(id: string) {
  try {
    await db.send(new UpdateCommand({
      TableName: tableName(), Key: key('PICKUP', id), ConditionExpression: 'attribute_exists(pk)',
      UpdateExpression: 'ADD #n :one', ExpressionAttributeNames: { '#n': 'blockedClaims' }, ExpressionAttributeValues: { ':one': 1 },
    }));
  } catch (error) {
    console.warn(JSON.stringify({ message: 'blocked-claim counter not updated', id, error: (error as Error).name }));
  }
}

/** Puts a claimed pickup back on the board. Only its claimant can do this. */
export async function releasePickup(id: string, volunteerId: string): Promise<Pickup> {
  const at = now();
  try {
    const { Attributes } = await retryOnContention(() => db.send(new UpdateCommand({
      TableName: tableName(), Key: key('PICKUP', id),
      ConditionExpression: 'attribute_exists(pk) AND #status = :claimed AND #claimedBy.#id = :v',
      UpdateExpression: 'SET #status = :available, #history = list_append(#history, :event) REMOVE #claimedBy, #claimedAt ADD #version :one',
      ExpressionAttributeNames: {
        '#status': 'status', '#claimedBy': 'claimedBy', '#claimedAt': 'claimedAt', '#id': 'id', '#history': 'history', '#version': 'version',
      },
      ExpressionAttributeValues: {
        ':claimed': 'CLAIMED', ':available': 'AVAILABLE', ':v': volunteerId, ':one': 1,
        ':event': [{ at, type: 'RELEASED', text: 'Back on the board:' }],
      },
      ReturnValues: 'ALL_NEW',
    })));
    return Attributes as Pickup;
  } catch (error) {
    if ((error as Error).name !== 'ConditionalCheckFailedException') throw error;
    if (!(await getPickup(id))) throw notFound('That pickup');
    throw conflict('NOT_YOUR_PICKUP', 'Only the volunteer holding this pickup can put it back.');
  }
}

/**
 * Delivery changes two items, the pickup and the shelter's needs, so it is one transaction: either both
 * change or neither does. If the shelter lowered its needs mid-route, the second condition fails and the
 * volunteer is told to reroute rather than dropping stock nobody asked for.
 */
export async function completePickup(id: string, volunteerId: string, rerouteTo?: string): Promise<{ pickup: Pickup; replay: boolean }> {
  const pickup = await getPickup(id);
  if (!pickup) throw notFound('That pickup');
  if (pickup.status === 'AVAILABLE') throw conflict('NOT_CLAIMED', 'Claim this pickup before marking it delivered.');
  if (pickup.claimedBy?.id !== volunteerId)
    throw conflict('NOT_YOUR_PICKUP', `${pickup.claimedBy?.name ?? 'Another volunteer'} is delivering this pickup.`);
  if (pickup.status === 'COMPLETED') return { pickup, replay: true };

  const shelterId = rerouteTo ?? pickup.shelterId;
  const shelter = await getShelter(shelterId);
  if (!shelter) throw notFound('That shelter');
  const at = now();
  try {
    await retryOnContention(() => db.send(new TransactWriteCommand({
      TransactItems: [
        { Update: {
          TableName: tableName(), Key: key('PICKUP', id),
          ConditionExpression: '#status = :claimed AND #claimedBy.#id = :v',
          UpdateExpression: 'SET #status = :completed, #completedAt = :at, #shelterId = :s, #history = list_append(#history, :event) ADD #version :one',
          ExpressionAttributeNames: {
            '#status': 'status', '#claimedBy': 'claimedBy', '#id': 'id', '#completedAt': 'completedAt',
            '#shelterId': 'shelterId', '#history': 'history', '#version': 'version',
          },
          ExpressionAttributeValues: {
            ':claimed': 'CLAIMED', ':completed': 'COMPLETED', ':v': volunteerId, ':at': at, ':s': shelterId, ':one': 1,
            ':event': [{ at, type: 'COMPLETED', text: `${pickup.claimedBy?.name} delivered ${units(pickup.quantity, pickup.item)} to ${shelter.name}` }],
          },
        } },
        { Update: {
          TableName: tableName(), Key: key('SHELTER', shelterId),
          ConditionExpression: 'attribute_exists(pk) AND #needs.#item >= :q',
          UpdateExpression: 'SET #needs.#item = #needs.#item - :q, #received.#item = #received.#item + :q, #updatedAt = :at ADD #version :one',
          ExpressionAttributeNames: { '#needs': 'needs', '#received': 'received', '#item': pickup.item, '#updatedAt': 'updatedAt', '#version': 'version' },
          ExpressionAttributeValues: { ':q': pickup.quantity, ':at': at, ':one': 1 },
        } },
      ],
    })));
  } catch (error) {
    const e = error as { name?: string; CancellationReasons?: { Code?: string }[] };
    if (e.name !== 'TransactionCanceledException') throw error;
    const [pickupReason, shelterReason] = e.CancellationReasons ?? [];
    if (pickupReason?.Code === 'ConditionalCheckFailed') {
      const fresh = await getPickup(id);
      if (fresh?.status === 'COMPLETED' && fresh.claimedBy?.id === volunteerId) return { pickup: fresh, replay: true };
      throw conflict('PICKUP_CHANGED', 'This pickup changed while you were delivering it. Refresh and try again.');
    }
    if (shelterReason?.Code === 'ConditionalCheckFailed') {
      const [fresh, all] = await Promise.all([getShelter(shelterId), listShelters()]);
      throw conflict('NEED_CHANGED', `${shelter.name} now needs ${fresh?.needs[pickup.item] ?? 0} ${pickup.item}, not ${pickup.quantity}. Choose another shelter.`, {
        stillNeeded: fresh?.needs[pickup.item] ?? 0,
        options: all.filter((s) => s.id !== shelterId && s.needs[pickup.item] >= pickup.quantity)
          .map((s) => ({ id: s.id, name: s.name, needs: s.needs[pickup.item] })),
      });
    }
    throw error;
  }
  return { pickup: (await getPickup(id))!, replay: false };
}

/** Optimistic lock: an edit based on numbers that a delivery or another coordinator has since changed is refused. */
export async function updateNeeds(id: string, input: NeedsUpdate): Promise<Shelter> {
  const shelter = await getShelter(id);
  if (!shelter) throw notFound('That shelter');
  const at = now();
  try {
    const { Attributes } = await retryOnContention(() => db.send(new UpdateCommand({
      TableName: tableName(), Key: key('SHELTER', id),
      ConditionExpression: 'attribute_exists(pk) AND #version = :expected',
      UpdateExpression: 'SET #needs = :needs, #urgency = :urgency, #updatedAt = :at, #history = list_append(#history, :event) ADD #version :one',
      ExpressionAttributeNames: { '#version': 'version', '#needs': 'needs', '#urgency': 'urgency', '#updatedAt': 'updatedAt', '#history': 'history' },
      ExpressionAttributeValues: {
        ':expected': input.expectedVersion, ':needs': input.needs, ':urgency': input.urgency ?? shelter.urgency, ':at': at, ':one': 1,
        ':event': [{ at, type: 'NEEDS_CHANGED', text: `${shelter.name} updated what it needs` }],
      },
      ReturnValues: 'ALL_NEW',
    })));
    return Attributes as Shelter;
  } catch (error) {
    if ((error as Error).name !== 'ConditionalCheckFailedException') throw error;
    const fresh = await getShelter(id);
    throw conflict('STALE_NEEDS', `${shelter.name}'s needs changed while you were editing. Check the new numbers and save again.`, {
      needs: fresh?.needs, version: fresh?.version,
    });
  }
}
