import { useState } from 'react';
import type { Dashboard, Person, PickupView } from '../../backend/src/domain.ts';
import { api, RequestError } from './api.ts';

const RACERS: Person[] = [{ id: 'meera-nair', name: 'Meera Nair' }, { id: 'arjun-rao', name: 'Arjun Rao' }];
interface Result { who: string; status: number; text: string; ms: number }
interface Outcome { results: Result[]; stored?: PickupView }

/** Runs a real race: two HTTP requests leave together and whatever the API answers is what you see. */
export function RacePanel({ data, refresh }: { data: Dashboard; refresh: () => Promise<void> }) {
  const [running, setRunning] = useState(false);
  const [error, setError] = useState('');
  const [outcome, setOutcome] = useState<Outcome>();

  const run = async () => {
    setRunning(true); setError(''); setOutcome(undefined);
    try {
      const { pickup } = await api.donate({ item: 'blankets', quantity: 1, donor: 'Race check', pointId: data.points[0]!.id, shelterId: data.shelters[0]!.id });
      const start = performance.now();
      const results = await Promise.all(RACERS.map(async (v): Promise<Result> => {
        try {
          await api.claim(pickup.id, v);
          return { who: v.name, status: 200, text: 'Got the pickup', ms: performance.now() - start };
        } catch (e) {
          return { who: v.name, status: (e as RequestError).status, text: (e as Error).message, ms: performance.now() - start };
        }
      }));
      setOutcome({ results, stored: (await api.dashboard()).pickups.find((p) => p.id === pickup.id) });
    } catch (e) { setError((e as Error).message); }
    await refresh();
    setRunning(false);
  };

  return (
    <section className="race" aria-labelledby="race">
      <div>
        <h2 id="race">Two volunteers, one pickup</h2>
        <p>Adds a one-blanket pickup, then Meera and Arjun both claim it at the same moment. DynamoDB decides, and only one can win.</p>
        <button className="primary" onClick={run} disabled={running}>{running ? 'Racing…' : outcome ? 'Race again' : 'Race two claims'}</button>
      </div>
      <div className="lanes" aria-live="polite">
        {error && <p className="notice bad">{error}</p>}
        {(outcome?.results ?? RACERS.map((r) => ({ who: r.name, status: 0, text: running ? 'Claiming…' : 'Ready', ms: 0 }))).map((r) => (
          <div key={r.who} className={`lane s${r.status}`}>
            <strong>{r.who}</strong><span>{r.text}</span><b>{r.status ? `HTTP ${r.status}` : ''}</b><small>{r.ms ? `${Math.round(r.ms)} ms` : ''}</small>
          </div>
        ))}
        {outcome?.stored && <p className="stored">The database now holds one claimant: <strong>{outcome.stored.claimedBy?.name}</strong>. Claims stopped: {outcome.stored.blockedClaims}.</p>}
      </div>
    </section>
  );
}
