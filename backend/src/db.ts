import { DynamoDBClient } from '@aws-sdk/client-dynamodb';
import { DynamoDBDocumentClient } from '@aws-sdk/lib-dynamodb';

const local = process.env.DYNAMODB_ENDPOINT;

/** With DYNAMODB_ENDPOINT set we talk to DynamoDB Local; otherwise to the real service with the Lambda role. */
export const client = new DynamoDBClient(
  local
    ? { endpoint: local, region: 'local', credentials: { accessKeyId: 'local', secretAccessKey: 'local' } }
    : { maxAttempts: 5 },
);
export const db = DynamoDBDocumentClient.from(client, { marshallOptions: { removeUndefinedValues: true } });
export const tableName = () => process.env.TABLE_NAME ?? 'blanketrun';

export const runtime = () =>
  local
    ? ({ mode: 'local', label: 'DynamoDB Local on this computer' } as const)
    : ({ mode: 'aws', label: `Lambda and DynamoDB in ${process.env.AWS_REGION ?? 'AWS'}` } as const);

/** Transactions touching the same item can cancel each other. That is contention, not a lost race, so retry it. */
export async function retryOnContention<T>(run: () => Promise<T>, attempts = 6): Promise<T> {
  for (let attempt = 1; ; attempt++) {
    try {
      return await run();
    } catch (error) {
      if (attempt >= attempts || !isContention(error)) throw error;
      await new Promise((r) => setTimeout(r, Math.random() * 25 * 2 ** attempt));
    }
  }
}

export function isContention(error: unknown): boolean {
  const e = error as { name?: string; CancellationReasons?: { Code?: string }[] };
  if (e?.name === 'TransactionConflictException') return true;
  if (e?.name !== 'TransactionCanceledException') return false;
  const codes = (e.CancellationReasons ?? []).map((r) => r.Code);
  return codes.includes('TransactionConflict') && !codes.includes('ConditionalCheckFailed');
}
