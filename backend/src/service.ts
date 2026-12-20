import { runtime } from './db.ts';
import {
  sum, units, URGENCIES, zero,
  type CollectionPoint, type Dashboard, type Pickup, type PickupView, type Shelter, type ShelterView,
} from './domain.ts';
import { badRequest, conflict } from './errors.ts';
import * as repo from './repo.ts';
import type { NewPickup } from './validation.ts';

const rank = (s: Pick<Shelter, 'urgency'>) => URGENCIES.indexOf(s.urgency);

/**
 * Stock is always derived from the pickups themselves, never kept in a second counter that could drift.
 * A bundle is in exactly one state, so available + in transit + delivered always equals donated.
 */
export function buildDashboard(pickups: Pickup[], shelters: Shelter[], points: CollectionPoint[]): Dashboard {
  const shelterViews = new Map<string, ShelterView>(
    shelters.map(({ history: _h, ...s }) => [s.id, { ...s, incoming: zero(), waiting: zero() }]),
  );
  const pointViews = new Map(points.map((p) => [p.id, { ...p, available: zero(), outForDelivery: zero() }]));
  const totals = { donated: 0, available: 0, inTransit: 0, delivered: 0, stillNeeded: 0, doubleClaimsBlocked: 0 };

  for (const p of pickups) {
    totals.donated += p.quantity;
    totals.doubleClaimsBlocked += p.blockedClaims;
    const point = pointViews.get(p.pointId);
    const shelter = shelterViews.get(p.shelterId);
    if (p.status === 'AVAILABLE') {
      totals.available += p.quantity;
      if (point) point.available[p.item] += p.quantity;
      if (shelter) shelter.waiting[p.item] += p.quantity;
    } else if (p.status === 'CLAIMED') {
      totals.inTransit += p.quantity;
      if (point) point.outForDelivery[p.item] += p.quantity;
      if (shelter) shelter.incoming[p.item] += p.quantity;
    } else totals.delivered += p.quantity;
  }
  for (const s of shelters) totals.stillNeeded += sum(s.needs);

  const order = { AVAILABLE: 0, CLAIMED: 1, COMPLETED: 2 } as const;
  return {
    runtime: runtime(),
    generatedAt: new Date().toISOString(),
    totals,
    shelters: [...shelterViews.values()].sort((a, b) => rank(a) - rank(b) || sum(b.needs) - sum(a.needs)),
    points: [...pointViews.values()].sort((a, b) => a.name.localeCompare(b.name)),
    pickups: pickups.map((p) => toView(p, shelters, points))
      .sort((a, b) => order[a.status] - order[b.status] || rank(a) - rank(b) || b.createdAt.localeCompare(a.createdAt)),
    activity: [
      // Claims and releases are written without reading the item first, so the bundle is named here.
      ...pickups.flatMap((p) => p.history.map((h) =>
        h.type === 'CLAIMED' || h.type === 'RELEASED' ? { ...h, text: `${h.text} ${units(p.quantity, p.item)}` } : h)),
      ...shelters.flatMap((s) => s.history),
    ].sort((a, b) => b.at.localeCompare(a.at)).slice(0, 12),
  };
}

function toView({ history: _h, ...p }: Pickup, shelters: Shelter[], points: CollectionPoint[]): PickupView {
  const s = shelters.find((x) => x.id === p.shelterId);
  const view: PickupView = {
    ...p,
    point: points.find((x) => x.id === p.pointId) ?? { id: p.pointId, name: p.pointId, area: '' },
    shelter: s ? { id: s.id, name: s.name, area: s.area, urgency: s.urgency } : { id: p.shelterId, name: p.shelterId, area: '', urgency: 'normal' },
    urgency: s?.urgency ?? 'normal',
  };
  if (p.status === 'CLAIMED' && s && s.needs[p.item] < p.quantity)
    view.reroute = {
      stillNeeded: s.needs[p.item],
      options: shelters.filter((x) => x.id !== s.id && x.needs[p.item] >= p.quantity)
        .sort((a, b) => rank(a) - rank(b)).map((x) => ({ id: x.id, name: x.name, needs: x.needs[p.item] })),
    };
  return view;
}

const load = () => Promise.all([repo.listPickups(), repo.listShelters(), repo.listPoints()]);
export const dashboard = async () => buildDashboard(...(await load()));
export const pickups = async () => (await dashboard()).pickups;

export async function donate(input: NewPickup): Promise<PickupView> {
  const [all, shelters, points] = await load();
  const point = points.find((p) => p.id === input.pointId);
  if (!point) throw badRequest('Choose a collection point from the list.', 'pointId');
  if (input.shelterId && !shelters.some((s) => s.id === input.shelterId)) throw badRequest('Choose a shelter from the list.', 'shelterId');

  const shelterId = input.shelterId ?? matchShelter(input, buildDashboard(all, shelters, points).shelters);
  if (!shelterId) throw conflict('NO_MATCHING_NEED', `No shelter needs ${input.quantity} more ${input.item} right now. Try a smaller bundle or pick a shelter yourself.`);
  return toView(await repo.createPickup({ ...input, shelterId }, point.name), shelters, points);
}

/** Most urgent shelter first, then the one with the biggest gap not already covered by other bundles. */
export function matchShelter(input: Pick<NewPickup, 'item' | 'quantity'>, shelters: ShelterView[]): string | undefined {
  const gap = (s: ShelterView) => s.needs[input.item] - s.incoming[input.item] - s.waiting[input.item];
  return shelters.filter((s) => gap(s) >= input.quantity).sort((a, b) => rank(a) - rank(b) || gap(b) - gap(a))[0]?.id;
}
