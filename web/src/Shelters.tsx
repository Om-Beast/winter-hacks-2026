import { ITEMS, sum, type ShelterView } from '../../backend/src/domain.ts';
import { Blanket, UrgencyTag } from './bits.tsx';

export function Shelters({ shelters, onEdit }: { shelters: ShelterView[]; onEdit: (s: ShelterView) => void }) {
  return (
    <section aria-labelledby="needs">
      <div className="head"><h2 id="needs">What shelters need</h2></div>
      <ul className="shelters">
        {shelters.map((s) => (
          <li key={s.id}>
            <div className="name">
              <div><h3>{s.name}</h3><p>{s.area}, {s.beds} beds</p></div>
              <UrgencyTag level={s.urgency} />
            </div>
            <ul className="items">
              {ITEMS.map((i) => {
                const covered = Math.min(s.incoming[i], s.needs[i]);
                const waiting = Math.min(s.waiting[i], s.needs[i] - covered);
                return (
                  <li key={i}>
                    <span>{i}</span>
                    <Blanket parts={[
                      { key: 'delivered', name: 'Delivered', value: s.received[i] }, { key: 'incoming', name: 'On the way', value: covered },
                      { key: 'waiting', name: 'Ready to claim', value: waiting }, { key: 'gap', name: 'No donation yet', value: s.needs[i] - covered - waiting },
                    ]} />
                    <b>{s.needs[i]}</b>
                  </li>
                );
              })}
            </ul>
            <div className="foot"><span>{sum(s.needs)} still needed</span><button className="quiet" onClick={() => onEdit(s)}>Update needs</button></div>
          </li>
        ))}
      </ul>
    </section>
  );
}
