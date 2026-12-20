import { useState } from 'react';
import type { Person, PickupView } from '../../backend/src/domain.ts';
import { UrgencyTag } from './bits.tsx';

interface Props { p: PickupView; me: Person; busy: boolean; onClaim: () => void; onDeliver: (shelterId?: string) => void; onRelease: () => void }

export function Ticket({ p, me, busy, onClaim, onDeliver, onRelease }: Props) {
  const [choice, setChoice] = useState('');
  const mine = p.claimedBy?.id === me.id;
  const options = p.reroute?.options ?? [];
  const target = options.find((o) => o.id === choice)?.id ?? options[0]?.id;

  return (
    <li className={`ticket ${p.urgency} ${p.status.toLowerCase()}`}>
      <div className="load"><strong>{p.quantity}</strong> {p.quantity === 1 ? p.item.slice(0, -1) : p.item}<UrgencyTag level={p.urgency} /></div>
      <dl className="route">
        <div><dt>Collect from</dt><dd>{p.point.name}</dd></div>
        <div><dt>{p.status === 'COMPLETED' ? 'Delivered to' : 'Deliver to'}</dt><dd>{p.shelter.name}, {p.shelter.area}</dd></div>
        <div><dt>Donated by</dt><dd>{p.donor}</dd></div>
      </dl>
      <div className="do">
        {p.status === 'AVAILABLE' && <button className="primary" disabled={busy} onClick={onClaim}>{busy ? 'Claiming…' : 'Claim pickup'}</button>}
        {p.status !== 'AVAILABLE' && <p className="holder">{p.status === 'CLAIMED' ? (mine ? 'You have this one' : `${p.claimedBy?.name} has this one`) : `By ${p.claimedBy?.name}`}</p>}
        {p.status === 'CLAIMED' && mine && !p.reroute && <button className="primary" disabled={busy} onClick={() => onDeliver()}>{busy ? 'Saving…' : 'Mark delivered'}</button>}
        {p.status === 'CLAIMED' && mine && <button className="quiet" disabled={busy} onClick={onRelease}>Put back</button>}
      </div>
      {p.reroute && (
        <div className="reroute">
          <p><strong>Needs changed on the way.</strong> {p.shelter.name} now needs {p.reroute.stillNeeded} {p.item}, and this bundle has {p.quantity}.</p>
          {mine && (target ? (
            <div className="pick">
              <label>Send it to
                <select value={target} onChange={(e) => setChoice(e.target.value)}>
                  {options.map((o) => <option key={o.id} value={o.id}>{o.name} (needs {o.needs})</option>)}
                </select>
              </label>
              <button className="primary" disabled={busy} onClick={() => onDeliver(target)}>Deliver there instead</button>
            </div>
          ) : <p>No other shelter needs this many right now. Put it back on the board, or ask a coordinator to update needs.</p>)}
        </div>
      )}
    </li>
  );
}
