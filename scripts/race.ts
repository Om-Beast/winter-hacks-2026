/** Usage: npm run test:race -- <api-url> [contenders] [rounds].  Set TABLE_NAME (and AWS credentials) to also read DynamoDB directly. */
import assert from 'node:assert/strict';
import { race } from './race-lib.ts';

const base = (process.argv[2] ?? 'http://localhost:3000').replace(/\/$/, '');
const contenders = Number(process.argv[3] ?? 2);
const rounds = Number(process.argv[4] ?? 5);
console.log(`Target: ${base}\n${rounds} rounds, ${contenders} volunteers claiming at once\n`);

for (let n = 1; n <= rounds; n++) {
  const r = await race(base, contenders);
  assert.equal(r.winners.length, 1, 'exactly one claim succeeds');
  assert.equal(r.losers.length, contenders - 1, 'everyone else gets 409');
  assert.equal(r.stored.claimedBy?.id, r.winners[0]!.who.volunteerId, 'the stored claimant is the winner');
  let direct = '';
  if (process.env.TABLE_NAME) {
    const { getPickup, removePickup } = await import('../backend/src/repo.ts');
    assert.equal((await getPickup(r.id))?.claimedBy?.id, r.winners[0]!.who.volunteerId, 'DynamoDB holds the same claimant');
    direct = ' | DynamoDB GetItem agrees';
    await removePickup(r.id);
  }
  console.log(`round ${n}: ${r.replies.map((x) => `${x.who.volunteerId}=${x.status}`).join(' ')} | stored claimant ${r.stored.claimedBy?.id}${direct}`);
}
console.log('\nPASS: one winner every round.');
