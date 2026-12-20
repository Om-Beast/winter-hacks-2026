export const ITEMS = ['blankets', 'jackets', 'sweaters', 'socks'] as const;
export type Item = (typeof ITEMS)[number];
export type Counts = Record<Item, number>;

export const URGENCIES = ['critical', 'high', 'normal'] as const;
export type Urgency = (typeof URGENCIES)[number];
export type PickupStatus = 'AVAILABLE' | 'CLAIMED' | 'COMPLETED';

export interface Person { id: string; name: string }
export interface HistoryEntry { at: string; type: 'CREATED' | 'CLAIMED' | 'COMPLETED' | 'RELEASED' | 'NEEDS_CHANGED'; text: string }

/** One donated bundle waiting at a collection point. Its quantity never changes after creation. */
export interface Pickup {
  id: string;
  item: Item;
  quantity: number;
  donor: string;
  pointId: string;
  shelterId: string;
  status: PickupStatus;
  createdAt: string;
  claimedBy?: Person;
  claimedAt?: string;
  completedAt?: string;
  /** Competing claims that DynamoDB rejected. */
  blockedClaims: number;
  version: number;
  history: HistoryEntry[];
}

export interface Shelter {
  id: string;
  name: string;
  area: string;
  beds: number;
  urgency: Urgency;
  /** Units still needed. Deliveries decrement this inside the same transaction that completes the pickup. */
  needs: Counts;
  received: Counts;
  version: number;
  updatedAt: string;
  history: HistoryEntry[];
}

export interface CollectionPoint { id: string; name: string; area: string }

export interface PickupView extends Omit<Pickup, 'history'> {
  point: CollectionPoint;
  shelter: Pick<Shelter, 'id' | 'name' | 'area' | 'urgency'>;
  urgency: Urgency;
  /** Present when the destination no longer needs this whole bundle. */
  reroute?: { stillNeeded: number; options: { id: string; name: string; needs: number }[] };
}

export interface ShelterView extends Omit<Shelter, 'history'> {
  /** Units on claimed pickups heading here now. */
  incoming: Counts;
  /** Units earmarked for this shelter but not yet claimed by a volunteer. */
  waiting: Counts;
}

export interface PointView extends CollectionPoint { available: Counts; outForDelivery: Counts }

export interface Dashboard {
  runtime: { mode: 'aws' | 'local'; label: string };
  generatedAt: string;
  totals: { donated: number; available: number; inTransit: number; delivered: number; stillNeeded: number; doubleClaimsBlocked: number };
  shelters: ShelterView[];
  points: PointView[];
  pickups: PickupView[];
  activity: HistoryEntry[];
}

export const zero = (): Counts => ({ blankets: 0, jackets: 0, sweaters: 0, socks: 0 });
export const units = (n: number, item: Item) => `${n} ${n === 1 ? item.slice(0, -1) : item}`;
export const sum = (c: Counts): number => ITEMS.reduce((n, i) => n + c[i], 0);
