import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { APIGatewayProxyEventV2 } from 'aws-lambda';
import { retryOnContention } from '../src/db.ts';
import { handler } from '../src/handler.ts';

// None of these requests reach the database: each must be rejected before any call is made.
const send = async (method: string, path: string, body?: string) => {
  const r = await handler({ rawPath: path, requestContext: { http: { method } }, body, isBase64Encoded: false } as unknown as APIGatewayProxyEventV2);
  return { status: r.statusCode, code: JSON.parse(r.body ?? '{}').error?.code };
};
const good = { item: 'blankets', quantity: 5, donor: 'Someone', pointId: 'lajpat-library' };

test('bad input is rejected with 400', async () => {
  const bad: unknown[] = [
    { ...good, quantity: 0 }, { ...good, quantity: -5 }, { ...good, quantity: 2.5 }, { ...good, quantity: '5' }, { ...good, quantity: 501 },
    { ...good, item: 'gold' }, { ...good, donor: ' ' }, { ...good, pointId: '../etc' }, { ...good, status: 'COMPLETED' }, [], null, 'x',
  ];
  for (const b of bad) assert.deepEqual(await send('POST', '/pickups', JSON.stringify(b)), { status: 400, code: 'INVALID_INPUT' }, JSON.stringify(b));
  assert.equal((await send('POST', '/pickups', '{oops')).status, 400);
  assert.equal((await send('POST', '/pickups')).status, 400);
  assert.equal((await send('POST', '/pickups/abc/claim', '{"volunteerId":"UPPER","volunteerName":"Ok"}')).status, 400);
  assert.equal((await send('PUT', '/shelters/abc/needs', '{"needs":{"blankets":-1,"jackets":0,"sweaters":0,"socks":0},"expectedVersion":1}')).status, 400);
  assert.equal((await send('PUT', '/shelters/abc/needs', '{"needs":{"blankets":1,"jackets":0,"sweaters":0,"socks":0}}')).status, 400);
});

test('oversized bodies, wrong methods and unknown paths', async () => {
  assert.equal((await send('POST', '/pickups', 'x'.repeat(10_001))).status, 413);
  assert.equal((await send('DELETE', '/pickups')).status, 405);
  assert.equal((await send('GET', '/../../etc/passwd')).status, 404);
});

// DynamoDB Local never raises transaction conflicts, so the retry rule is checked here with stand-in errors.
test('contention is retried, a failed condition is not', async () => {
  const cancelled = (...codes: string[]) => Object.assign(new Error(), { name: 'TransactionCanceledException', CancellationReasons: codes.map((Code) => ({ Code })) });
  let calls = 0;
  assert.equal(await retryOnContention(async () => { if (++calls < 3) throw cancelled('None', 'TransactionConflict'); return 'done'; }), 'done');
  assert.equal(calls, 3);
  calls = 0;
  await assert.rejects(retryOnContention(async () => { calls++; throw cancelled('ConditionalCheckFailed', 'None'); }));
  assert.equal(calls, 1);
});
