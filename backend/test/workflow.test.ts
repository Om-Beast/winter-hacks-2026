import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { call } from '../../scripts/race-lib.ts';
import { ITEMS, sum, type Dashboard, type Pickup, type PickupView, type Shelter } from '../src/domain.ts';
import { start } from './harness.ts';

type Err = { error?: { code: string; message: string; stillNeeded?: number; options?: { id: string }[] } };
let app: Awaited<ReturnType<typeof start>>;
before(async () => { app = await start(); });
after(() => app.stop());

const dash = async () => (await call<Dashboard>(app.url, 'GET', '/dashboard')).body;
const shelter = async (id: string) => (await dash()).shelters.find((s) => s.id === id)!;
const me = { volunteerId: 'test-vol', volunteerName: 'Test Volunteer' };
const donate = async (body: object) =>
  (await call<{ pickup: PickupView }>(app.url, 'POST', '/pickups', { item: 'blankets', quantity: 10, donor: 'Tester', pointId: 'lajpat-library', ...body })).body.pickup;

/** No stock appears or vanishes, and what shelters received equals what was delivered. */
async function assertStockBalances() {
  const d = await dash();
  assert.equal(d.totals.available + d.totals.inTransit + d.totals.delivered, d.totals.donated);
  assert.equal(d.shelters.reduce((n, s) => n + sum(s.received), 0), d.totals.delivered);
  for (const s of d.shelters) for (const i of ITEMS) assert.ok(s.needs[i] >= 0, `${s.id} ${i} went negative`);
}

test('donate, claim, deliver: stock and shelter need move together', async () => {
  const before = await shelter('saket-womens-shelter');
  const p = await donate({ shelterId: 'saket-womens-shelter' });
  assert.equal(p.status, 'AVAILABLE');
  assert.equal((await call(app.url, 'POST', `/pickups/${p.id}/claim`, me)).status, 200);
  assert.equal((await shelter('saket-womens-shelter')).incoming.blankets, 10);
  assert.equal((await call(app.url, 'POST', `/pickups/${p.id}/complete`, { volunteerId: me.volunteerId })).status, 200);
  const now = await shelter('saket-womens-shelter');
  assert.equal(now.needs.blankets, before.needs.blankets - 10);
  assert.equal(now.received.blankets, before.received.blankets + 10);
  await assertStockBalances();
});

test('a donation with no shelter chosen goes to the most urgent one with room', async () => {
  assert.equal((await donate({ quantity: 5 })).shelterId, 'yamuna-night-shelter');
});

test('needs change mid-route: delivery is refused, rerouting works, nothing is half-written', async () => {
  const p = await donate({ shelterId: 'asha-family-home', quantity: 20 });
  await call(app.url, 'POST', `/pickups/${p.id}/claim`, me);
  const s = await shelter('asha-family-home');
  const put = await call(app.url, 'PUT', '/shelters/asha-family-home/needs', { needs: { ...s.needs, blankets: 5 }, expectedVersion: s.version });
  assert.equal(put.status, 200);

  const flagged = (await dash()).pickups.find((x) => x.id === p.id)!;
  assert.equal(flagged.reroute?.stillNeeded, 5, 'the board warns the volunteer before they arrive');

  const refused = await call<Err>(app.url, 'POST', `/pickups/${p.id}/complete`, { volunteerId: me.volunteerId });
  assert.equal(refused.status, 409);
  assert.equal(refused.body.error?.code, 'NEED_CHANGED');
  assert.equal((await app.repo.getPickup(p.id))!.status, 'CLAIMED', 'the pickup half of the transaction rolled back');
  assert.equal((await shelter('asha-family-home')).needs.blankets, 5);

  const to = refused.body.error!.options![0]!.id;
  const done = await call<{ pickup: Pickup }>(app.url, 'POST', `/pickups/${p.id}/complete`, { volunteerId: me.volunteerId, shelterId: to });
  assert.equal(done.status, 200);
  assert.equal(done.body.pickup.shelterId, to);
  await assertStockBalances();
});

test('ten simultaneous delivery confirmations count once', async () => {
  const p = await donate({ shelterId: 'station-road-shelter' });
  await call(app.url, 'POST', `/pickups/${p.id}/claim`, me);
  const before = (await shelter('station-road-shelter')).needs.blankets;
  const all = await Promise.all(Array.from({ length: 10 }, () => call(app.url, 'POST', `/pickups/${p.id}/complete`, { volunteerId: me.volunteerId })));
  assert.ok(all.every((r) => r.status === 200), JSON.stringify(all.map((r) => r.body)));
  assert.equal((await shelter('station-road-shelter')).needs.blankets, before - 10);
  await assertStockBalances();
});

test('two bundles racing for the last of a need: only one fits', async () => {
  const s = await shelter('saket-womens-shelter');
  await call(app.url, 'PUT', '/shelters/saket-womens-shelter/needs', { needs: { ...s.needs, jackets: 10 }, expectedVersion: s.version });
  const ids: string[] = [];
  for (let i = 0; i < 2; i++) {
    const p = await donate({ item: 'jackets', shelterId: 'saket-womens-shelter' });
    await call(app.url, 'POST', `/pickups/${p.id}/claim`, me);
    ids.push(p.id);
  }
  const all = await Promise.all(ids.map((id) => call(app.url, 'POST', `/pickups/${id}/complete`, { volunteerId: me.volunteerId })));
  assert.deepEqual(all.map((r) => r.status).sort(), [200, 409]);
  assert.equal((await shelter('saket-womens-shelter')).needs.jackets, 0);
  await assertStockBalances();
});

test('a coordinator saving over newer numbers is refused', async () => {
  const s = await shelter('yamuna-night-shelter');
  const edit = { needs: { ...s.needs, socks: 99 }, expectedVersion: s.version };
  const both = await Promise.all([1, 2].map(() => call<{ shelter?: Shelter } & Err>(app.url, 'PUT', '/shelters/yamuna-night-shelter/needs', edit)));
  assert.deepEqual(both.map((r) => r.status).sort(), [200, 409]);
  assert.equal(both.find((r) => r.status === 409)!.body.error?.code, 'STALE_NEEDS');
});

test('only the claimant can deliver or put back a pickup', async () => {
  const p = await donate({});
  assert.equal((await call<Err>(app.url, 'POST', `/pickups/${p.id}/complete`, { volunteerId: 'someone-else' })).body.error?.code, 'NOT_CLAIMED');
  await call(app.url, 'POST', `/pickups/${p.id}/claim`, me);
  for (const action of ['complete', 'release'])
    assert.equal((await call<Err>(app.url, 'POST', `/pickups/${p.id}/${action}`, { volunteerId: 'someone-else' })).body.error?.code, 'NOT_YOUR_PICKUP');
  assert.equal((await call(app.url, 'POST', `/pickups/${p.id}/release`, { volunteerId: me.volunteerId })).status, 200);
  assert.equal((await app.repo.getPickup(p.id))!.claimedBy, undefined);
  assert.equal((await call(app.url, 'POST', `/pickups/${p.id}/claim`, { volunteerId: 'next-vol', volunteerName: 'Next' })).status, 200);
});
