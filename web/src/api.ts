import type { Counts, Dashboard, Item, Person, Pickup, Urgency } from '../../backend/src/domain.ts';

export class RequestError extends Error {
  constructor(readonly status: number, readonly code: string, message: string) { super(message); }
}

async function send<T>(method: string, path: string, body?: unknown): Promise<T> {
  let res: Response;
  try {
    res = await fetch(path, { method, ...(body ? { body: JSON.stringify(body), headers: { 'content-type': 'application/json' } } : {}) });
  } catch {
    throw new RequestError(0, 'OFFLINE', 'Could not reach BlanketRun. Check your connection and try again.');
  }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new RequestError(res.status, data.error?.code ?? 'ERROR', data.error?.message ?? data.message ?? `Request failed (${res.status}).`);
  return data as T;
}

const who = (v: Person) => ({ volunteerId: v.id, volunteerName: v.name });
export const api = {
  dashboard: () => send<Dashboard>('GET', '/dashboard'),
  donate: (b: { item: Item; quantity: number; donor: string; pointId: string; shelterId?: string }) => send<{ pickup: Pickup & { shelter: { name: string } } }>('POST', '/pickups', b),
  claim: (id: string, v: Person) => send<{ pickup: Pickup }>('POST', `/pickups/${id}/claim`, who(v)),
  complete: (id: string, v: Person, shelterId?: string) => send<{ pickup: Pickup }>('POST', `/pickups/${id}/complete`, { volunteerId: v.id, ...(shelterId ? { shelterId } : {}) }),
  release: (id: string, v: Person) => send<{ pickup: Pickup }>('POST', `/pickups/${id}/release`, { volunteerId: v.id }),
  needs: (id: string, b: { needs: Counts; urgency: Urgency; expectedVersion: number }) => send('PUT', `/shelters/${id}/needs`, b),
};
