import { ITEMS, URGENCIES, type Counts, type Item, type Person, type Urgency } from './domain.ts';
import { badRequest } from './errors.ts';

type Obj = Record<string, unknown>;
const ID = /^[a-z0-9][a-z0-9-]{1,63}$/;
export const MAX_UNITS = 5000;

export function object(value: unknown): Obj {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) throw badRequest('Send a JSON object in the request body.');
  return value as Obj;
}

function onlyKeys(body: Obj, allowed: string[]) {
  const extra = Object.keys(body).find((k) => !allowed.includes(k));
  if (extra) throw badRequest(`Unknown field "${extra.slice(0, 40)}". Allowed: ${allowed.join(', ')}.`, extra.slice(0, 40));
}

export function id(value: unknown, field: string): string {
  if (typeof value !== 'string' || !ID.test(value)) throw badRequest(`${field} must be 2-64 lowercase letters, digits or hyphens.`, field);
  return value;
}

function text(value: unknown, field: string, max = 60): string {
  if (typeof value !== 'string') throw badRequest(`${field} must be text.`, field);
  const clean = value.replace(/[\u0000-\u001f\u007f]/g, '').trim().replace(/\s+/g, ' ');
  if (clean.length < 2 || clean.length > max) throw badRequest(`${field} must be 2-${max} characters.`, field);
  return clean;
}

function int(value: unknown, field: string, min: number, max: number): number {
  if (typeof value !== 'number' || !Number.isInteger(value) || value < min || value > max)
    throw badRequest(`${field} must be a whole number from ${min} to ${max}.`, field);
  return value;
}

function oneOf<T extends string>(value: unknown, field: string, allowed: readonly T[]): T {
  if (!allowed.includes(value as T)) throw badRequest(`${field} must be one of: ${allowed.join(', ')}.`, field);
  return value as T;
}

export interface NewPickup { item: Item; quantity: number; donor: string; pointId: string; shelterId?: string }
export function newPickup(raw: unknown): NewPickup {
  const b = object(raw);
  onlyKeys(b, ['item', 'quantity', 'donor', 'pointId', 'shelterId']);
  return {
    item: oneOf(b.item, 'item', ITEMS),
    quantity: int(b.quantity, 'quantity', 1, 500),
    donor: text(b.donor, 'donor'),
    pointId: id(b.pointId, 'pointId'),
    ...(b.shelterId === undefined ? {} : { shelterId: id(b.shelterId, 'shelterId') }),
  };
}

export function volunteer(raw: unknown): Person {
  const b = object(raw);
  onlyKeys(b, ['volunteerId', 'volunteerName']);
  return { id: id(b.volunteerId, 'volunteerId'), name: text(b.volunteerName, 'volunteerName') };
}

export function completion(raw: unknown): { volunteerId: string; shelterId?: string } {
  const b = object(raw);
  onlyKeys(b, ['volunteerId', 'shelterId']);
  return {
    volunteerId: id(b.volunteerId, 'volunteerId'),
    ...(b.shelterId === undefined ? {} : { shelterId: id(b.shelterId, 'shelterId') }),
  };
}

export interface NeedsUpdate { needs: Counts; urgency?: Urgency; expectedVersion: number }
export function needsUpdate(raw: unknown): NeedsUpdate {
  const b = object(raw);
  onlyKeys(b, ['needs', 'urgency', 'expectedVersion']);
  const n = object(b.needs);
  onlyKeys(n, [...ITEMS]);
  const needs = Object.fromEntries(ITEMS.map((i) => [i, int(n[i], `needs.${i}`, 0, MAX_UNITS)])) as Counts;
  return {
    needs,
    expectedVersion: int(b.expectedVersion, 'expectedVersion', 1, Number.MAX_SAFE_INTEGER),
    ...(b.urgency === undefined ? {} : { urgency: oneOf(b.urgency, 'urgency', URGENCIES) }),
  };
}
