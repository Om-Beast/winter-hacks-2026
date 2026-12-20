import { randomUUID } from 'node:crypto';
import { startDynamoDB } from '../local/dynamodb.ts';

/** Real HTTP server, real Lambda handler, real DynamoDB engine (DynamoDB Local), and a fresh table per test file. */
export async function start() {
  const { endpoint, stop } = await startDynamoDB(Number(process.env.TEST_DDB_PORT ?? 8123));
  process.env.DYNAMODB_ENDPOINT = endpoint;
  process.env.TABLE_NAME = `test-${randomUUID().slice(0, 8)}`;
  const { ensureTable, seed } = await import('../local/table.ts');
  const { startServer } = await import('../local/server.ts');
  const repo = await import('../src/repo.ts');
  await ensureTable();
  await seed();
  const server = await startServer(0);
  return { url: server.url, repo, stop: () => { server.close(); stop(); } };
}
