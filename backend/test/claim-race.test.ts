import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { call, race, type ClaimReply } from '../../scripts/race-lib.ts';
import { start } from './harness.ts';

let app: Awaited<ReturnType<typeof start>>;
before(async () => { app = await start(); });
after(() => app.stop());

test('two simultaneous claims: one 200, one 409, one claimant in the database', async () => {
  const r = await race(app.url, 2);
  assert.equal(r.winners.length, 1);
  assert.equal(r.losers.length, 1);
  assert.equal(r.losers[0]!.body.error?.code, 'ALREADY_CLAIMED');

  const winner = r.winners[0]!.who;
  assert.equal(r.losers[0]!.body.error?.claimedBy?.id, winner.volunteerId, 'the 409 names the real winner');

  // Read the item straight from DynamoDB, not through the API.
  const item = (await app.repo.getPickup(r.id))!;
  assert.equal(item.status, 'CLAIMED');
  assert.deepEqual(item.claimedBy, { id: winner.volunteerId, name: winner.volunteerName });
  assert.equal(item.version, 2, 'exactly one claim was ever written');
  assert.equal(item.history.filter((h) => h.type === 'CLAIMED').length, 1);
  assert.equal(item.blockedClaims, 1);
});

test('25 volunteers, 20 rounds: never more than one winner', async () => {
  for (let round = 0; round < 20; round++) {
    const r = await race(app.url, 25);
    assert.equal(r.winners.length, 1);
    assert.equal(r.losers.length, 24);
    const item = (await app.repo.getPickup(r.id))!;
    assert.equal(item.claimedBy?.id, r.winners[0]!.who.volunteerId);
    assert.equal(item.version, 2);
    assert.equal(item.blockedClaims, 24);
  }
});

test('the winner retrying the same claim is told they already have it', async () => {
  const r = await race(app.url, 2);
  const again = await call<ClaimReply>(app.url, 'POST', `/pickups/${r.id}/claim`, r.winners[0]!.who);
  assert.equal(again.status, 200);
  assert.equal(again.body.replay, true);
  assert.equal((await app.repo.getPickup(r.id))!.version, 2, 'the retry wrote nothing');
});

test('claiming a pickup that does not exist is 404 and creates nothing', async () => {
  const r = await call<ClaimReply>(app.url, 'POST', '/pickups/nope-123/claim', { volunteerId: 'racer-1', volunteerName: 'Racer 1' });
  assert.equal(r.status, 404);
  assert.equal(await app.repo.getPickup('nope-123'), undefined);
});
