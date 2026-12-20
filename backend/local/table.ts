import { CreateTableCommand, DescribeTableCommand, waitUntilTableExists } from '@aws-sdk/client-dynamodb';
import { PutCommand } from '@aws-sdk/lib-dynamodb';
import { client, db, tableName } from '../src/db.ts';
import { zero, type Shelter } from '../src/domain.ts';
import * as repo from '../src/repo.ts';
import * as data from './seed-data.ts';

/** Local only. On AWS the table comes from template.yaml with the same key schema. */
export async function ensureTable() {
  const TableName = tableName();
  try {
    await client.send(new DescribeTableCommand({ TableName }));
  } catch (error) {
    if ((error as Error).name !== 'ResourceNotFoundException') throw error;
    await client.send(new CreateTableCommand({
      TableName, BillingMode: 'PAY_PER_REQUEST',
      KeySchema: [{ AttributeName: 'pk', KeyType: 'HASH' }, { AttributeName: 'sk', KeyType: 'RANGE' }],
      AttributeDefinitions: [{ AttributeName: 'pk', AttributeType: 'S' }, { AttributeName: 'sk', AttributeType: 'S' }],
    }));
    await waitUntilTableExists({ client, maxWaitTime: 30 }, { TableName });
  }
}

/** Adds sample data to an empty table, moving bundles through the same claim and delivery code the API uses. */
export async function seed(): Promise<boolean> {
  if ((await repo.listShelters()).length) return false;
  const at = new Date().toISOString();
  for (const p of data.points) await db.send(new PutCommand({ TableName: tableName(), Item: { pk: 'POINT', sk: p.id, ...p } }));
  for (const s of data.shelters) {
    const item: Shelter = { ...s, received: zero(), version: 1, updatedAt: at, history: [] };
    await db.send(new PutCommand({ TableName: tableName(), Item: { pk: 'SHELTER', sk: s.id, ...item } }));
  }
  for (const { then, by, ...input } of data.pickups) {
    const place = data.points.find((p) => p.id === input.pointId)!.name;
    const pickup = await repo.createPickup(input, place);
    const volunteer = by ? data.volunteers[by] : undefined;
    if (then && volunteer) await repo.claimPickup(pickup.id, volunteer);
    if (then === 'delivered' && volunteer) await repo.completePickup(pickup.id, volunteer.id);
  }
  return true;
}
