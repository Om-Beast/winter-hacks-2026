import type { Dashboard, Pickup, PickupView } from '../backend/src/domain.ts';

export async function call<T>(base: string, method: string, path: string, body?: unknown) {
  const res = await fetch(base + path, {
    method, ...(body === undefined ? {} : { body: JSON.stringify(body), headers: { 'content-type': 'application/json' } }),
  });
  return { status: res.status, body: (await res.json()) as T };
}
export interface ClaimReply { pickup?: Pickup; replay?: boolean; error?: { code: string; message: string; claimedBy?: { id: string; name: string } } }

/** Creates one available pickup, then fires every claim at once over real HTTP. Nothing is mocked or staggered. */
export async function race(base: string, contenders = 2) {
  const dash = (await call<Dashboard>(base, 'GET', '/dashboard')).body;
  const seeded = await call<{ pickup: PickupView }>(base, 'POST', '/pickups', {
    item: 'blankets', quantity: 1, donor: 'Race test', pointId: dash.points[0]!.id, shelterId: dash.shelters[0]!.id,
  });
  if (seeded.status !== 201) throw new Error(`Could not create a pickup: ${JSON.stringify(seeded.body)}`);
  const id = seeded.body.pickup.id;
  const volunteers = Array.from({ length: contenders }, (_, i) => ({ volunteerId: `racer-${i + 1}`, volunteerName: `Racer ${i + 1}` }));
  const replies = await Promise.all(volunteers.map(async (who) => ({ who, ...(await call<ClaimReply>(base, 'POST', `/pickups/${id}/claim`, who)) })));
  const stored = (await call<{ pickups: PickupView[] }>(base, 'GET', '/pickups')).body.pickups.find((p) => p.id === id)!;
  return { id, replies, winners: replies.filter((r) => r.status === 200), losers: replies.filter((r) => r.status === 409), stored };
}
