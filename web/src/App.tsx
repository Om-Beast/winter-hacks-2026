import { useCallback, useEffect, useRef, useState } from 'react';
import type { Dashboard, Person, PickupStatus, PickupView, ShelterView } from '../../backend/src/domain.ts';
import { api, RequestError } from './api.ts';
import { Blanket } from './bits.tsx';
import { DonateDialog, NeedsDialog } from './dialogs.tsx';
import { RacePanel } from './RacePanel.tsx';
import { Shelters } from './Shelters.tsx';
import { Ticket } from './Ticket.tsx';
import { ITEMS, sum, units } from '../../backend/src/domain.ts';

export const VOLUNTEERS: Person[] = [
  { id: 'meera-nair', name: 'Meera Nair' },
  { id: 'arjun-rao', name: 'Arjun Rao' },
  { id: 'farhan-ali', name: 'Farhan Ali' },
  { id: 'kavya-singh', name: 'Kavya Singh' },
];
const TABS: [PickupStatus, string][] = [['AVAILABLE', 'Ready to claim'], ['CLAIMED', 'On the way'], ['COMPLETED', 'Delivered']];
const EMPTY: Record<PickupStatus, string> = {
  AVAILABLE: 'Every bundle has a volunteer. Donate a bundle to add one to the board.',
  CLAIMED: 'Nobody is on the road. Claim a pickup to start a run.',
  COMPLETED: 'No deliveries yet. They appear here once a volunteer marks one delivered.',
};

export interface Notice { kind: 'good' | 'bad'; text: string }

export function App() {
  const [data, setData] = useState<Dashboard>();
  const [offline, setOffline] = useState('');
  const [me, setMe] = useState<Person>(VOLUNTEERS[0]!);
  const [tab, setTab] = useState<PickupStatus>('AVAILABLE');
  const [busy, setBusy] = useState('');
  const [notice, setNotice] = useState<Notice>();
  const [donating, setDonating] = useState(false);
  const [editing, setEditing] = useState<ShelterView>();
  const latest = useRef(0);

  const refresh = useCallback(async () => {
    const ticket = ++latest.current;
    try {
      const next = await api.dashboard();
      if (ticket === latest.current) { setData(next); setOffline(''); } // ignore replies that arrive out of order
    } catch (e) {
      if (ticket === latest.current) setOffline((e as Error).message);
    }
  }, []);

  useEffect(() => {
    void refresh();
    const timer = setInterval(() => { if (!document.hidden) void refresh(); }, 4000);
    return () => clearInterval(timer);
  }, [refresh]);

  const act = async (id: string, run: () => Promise<unknown>, done: string, next?: PickupStatus) => {
    setBusy(id);
    setNotice(undefined);
    try {
      await run();
      setNotice({ kind: 'good', text: done });
      if (next) setTab(next);
    } catch (e) {
      const lost = e instanceof RequestError && e.status === 409;
      setNotice({ kind: 'bad', text: lost ? `${(e as Error).message} Nothing was changed by your request.` : (e as Error).message });
    }
    await refresh();
    setBusy('');
  };

  if (!data)
    return <main className="loading"><h1>BlanketRun</h1><p role="status">{offline || 'Loading tonight’s board…'}</p></main>;

  const { totals } = data;
  const shown = data.pickups.filter((p) => p.status === tab);
  const label = (p: PickupView) => units(p.quantity, p.item);

  return (
    <>
      <header className="bar">
        <div className="brand"><img src="/icon.svg" alt="" width="34" height="34" /><span>BlanketRun</span></div>
        <label className="me">Volunteering as
          <select value={me.id} onChange={(e) => setMe(VOLUNTEERS.find((v) => v.id === e.target.value)!)}>
            {VOLUNTEERS.map((v) => <option key={v.id} value={v.id}>{v.name}</option>)}
          </select>
        </label>
        <button className="primary" onClick={() => setDonating(true)}>Donate a bundle</button>
      </header>

      <main>
        {offline && <p className="notice bad" role="alert">{offline} Showing the last numbers received.</p>}

        <section className="hero" aria-label="Tonight’s stock">
          <h1>{totals.stillNeeded.toLocaleString('en-IN')} warm things still needed across {data.shelters.length} shelters</h1>
          <Blanket big parts={[
            { key: 'delivered', name: 'Delivered', value: totals.delivered },
            { key: 'incoming', name: 'On the way', value: totals.inTransit },
            { key: 'waiting', name: 'Ready to claim', value: totals.available },
          ]} />
          <dl className="key">
            <div><dt><i className="delivered" />Delivered</dt><dd>{totals.delivered}</dd></div>
            <div><dt><i className="incoming" />On the way</dt><dd>{totals.inTransit}</dd></div>
            <div><dt><i className="waiting" />Ready to claim</dt><dd>{totals.available}</dd></div>
            <div><dt>Donated in total</dt><dd>{totals.donated}</dd></div>
            <div><dt>Double claims stopped</dt><dd>{totals.doubleClaimsBlocked}</dd></div>
          </dl>
        </section>

        <div className="columns">
          <div className="stack"><section aria-labelledby="board">
            <div className="head"><h2 id="board">Pickups</h2>
              <div className="tabs" role="group" aria-label="Show pickups that are">
                {TABS.map(([status, name]) => (
                  <button key={status} aria-pressed={tab === status} onClick={() => setTab(status)}>
                    {name} <b>{data.pickups.filter((p) => p.status === status).length}</b>
                  </button>
                ))}
              </div>
            </div>
            <div aria-live="polite">{notice && <p className={`notice ${notice.kind}`}>{notice.text}</p>}</div>
            {shown.length ? (
              <ul className="tickets">
                {shown.map((p) => (
                  <Ticket key={p.id} p={p} me={me} busy={busy === p.id}
                    onClaim={() => act(p.id, () => api.claim(p.id, me), `${label(p)} claimed. Collect from ${p.point.name}.`, 'CLAIMED')}
                    onDeliver={(to) => act(p.id, () => api.complete(p.id, me, to), `${label(p)} delivered. The shelter’s needs are updated.`, 'COMPLETED')}
                    onRelease={() => act(p.id, () => api.release(p.id, me), `${label(p)} put back on the board.`, 'AVAILABLE')} />
                ))}
              </ul>
            ) : <p className="empty">{EMPTY[tab]}</p>}
          </section>
          <section aria-labelledby="points">
            <h2 id="points">Stock at collection points</h2>
            <div className="scroll"><table>
              <thead><tr><th scope="col">Collection point</th>{ITEMS.map((i) => <th key={i} scope="col" className="num">{i}</th>)}<th scope="col" className="num">On the way</th></tr></thead>
              <tbody>{data.points.map((p) => (
                <tr key={p.id}><th scope="row">{p.name}</th>{ITEMS.map((i) => <td key={i} className={`num ${p.available[i] ? '' : 'nil'}`}>{p.available[i]}</td>)}<td className="num">{sum(p.outForDelivery)}</td></tr>
              ))}</tbody>
            </table></div>
          </section></div>

          <Shelters shelters={data.shelters} onEdit={setEditing} />
        </div>

        <RacePanel data={data} refresh={refresh} />

          <section aria-labelledby="log">
            <h2 id="log">What just happened</h2>
            <ol className="log">{data.activity.slice(0, 8).map((a, i) => (
              <li key={a.at + i}><time dateTime={a.at}>{new Date(a.at).toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit' })}</time>{a.text}</li>
            ))}</ol>
          </section>
      </main>

      <footer>
        <p><strong className={data.runtime.mode}>{data.runtime.mode === 'aws' ? 'Running on AWS' : 'Running locally, not on AWS'}</strong> {data.runtime.label}</p>
        <p>Shelters, donors and volunteers shown here are fictional sample data.</p>
      </footer>

      {donating && <DonateDialog data={data} onClose={() => setDonating(false)} onDone={(text) => { setDonating(false); setTab('AVAILABLE'); setNotice({ kind: 'good', text }); void refresh(); }} />}
      {editing && <NeedsDialog shelter={data.shelters.find((s) => s.id === editing.id) ?? editing} onClose={() => setEditing(undefined)} onDone={(text) => { setEditing(undefined); setNotice({ kind: 'good', text }); void refresh(); }} />}
    </>
  );
}
