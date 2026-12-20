import { useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { ITEMS, units, URGENCIES, type Counts, type Dashboard, type Item, type ShelterView, type Urgency } from '../../backend/src/domain.ts';
import { api } from './api.ts';

function Dialog({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => { if (!ref.current?.open) ref.current?.showModal(); }, []);
  return <dialog ref={ref} onClose={onClose} aria-label={title}><h2>{title}</h2>{children}</dialog>;
}
interface Props { onClose: () => void; onDone: (message: string) => void }

export function DonateDialog({ data, onClose, onDone }: Props & { data: Dashboard }) {
  const [item, setItem] = useState<Item>('blankets');
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const submit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    const shelterId = String(f.get('shelterId'));
    setSaving(true);
    try {
      const { pickup } = await api.donate({
        item, quantity: Number(f.get('quantity')), donor: String(f.get('donor')), pointId: String(f.get('pointId')), ...(shelterId ? { shelterId } : {}),
      });
      onDone(`${units(pickup.quantity, pickup.item)} added to the board for ${pickup.shelter.name}.`);
    } catch (err) { setError((err as Error).message); setSaving(false); }
  };
  return (
    <Dialog title="Donate a bundle" onClose={onClose}>
      <form onSubmit={submit}>
        <div className="pair">
          <label>How many<input name="quantity" type="number" min={1} max={500} defaultValue={10} required autoFocus /></label>
          <label>Of what<select value={item} onChange={(e) => setItem(e.target.value as Item)}>{ITEMS.map((i) => <option key={i}>{i}</option>)}</select></label>
        </div>
        <label>Your name or group<input name="donor" minLength={2} maxLength={60} required placeholder="Sector 9 RWA" /></label>
        <label>Where you’ll drop it off<select name="pointId">{data.points.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select></label>
        <label>Shelter<select name="shelterId" defaultValue=""><option value="">Send where it’s needed most</option>
          {data.shelters.map((s) => <option key={s.id} value={s.id}>{s.name} (needs {s.needs[item]})</option>)}</select></label>
        {error && <p className="notice bad" role="alert">{error}</p>}
        <div className="actions"><button type="button" className="quiet" onClick={onClose}>Cancel</button><button className="primary" disabled={saving}>{saving ? 'Adding…' : 'Donate bundle'}</button></div>
      </form>
    </Dialog>
  );
}

export function NeedsDialog({ shelter, onClose, onDone }: Props & { shelter: ShelterView }) {
  const [base, setBase] = useState(shelter); // the version these edits are based on
  const [needs, setNeeds] = useState<Counts>(shelter.needs);
  const [urgency, setUrgency] = useState<Urgency>(shelter.urgency);
  const [error, setError] = useState('');
  const moved = shelter.version !== base.version;
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    try {
      await api.needs(shelter.id, { needs, urgency, expectedVersion: base.version });
      onDone(`${shelter.name}’s needs updated.`);
    } catch (err) { setError((err as Error).message); }
  };
  return (
    <Dialog title={`Update needs for ${shelter.name}`} onClose={onClose}>
      <form onSubmit={submit}>
        <div className="pair">{ITEMS.map((i) => (
          <label key={i}>{i[0]!.toUpperCase() + i.slice(1)} still needed
            <input type="number" min={0} max={5000} required value={needs[i]} onChange={(e) => setNeeds({ ...needs, [i]: e.target.valueAsNumber || 0 })} /></label>
        ))}</div>
        <label>Urgency<select value={urgency} onChange={(e) => setUrgency(e.target.value as Urgency)}>{URGENCIES.map((u) => <option key={u} value={u}>{{ critical: 'Critical', high: 'High need', normal: 'Steady need' }[u]}</option>)}</select></label>
        {error && <p className="notice bad" role="alert">{error}</p>}
        {moved && <p className="notice bad">These numbers changed while you were editing. <button type="button" className="quiet" onClick={() => { setBase(shelter); setNeeds(shelter.needs); setUrgency(shelter.urgency); setError(''); }}>Load the new numbers</button></p>}
        <div className="actions"><button type="button" className="quiet" onClick={onClose}>Cancel</button><button className="primary">Save needs</button></div>
      </form>
    </Dialog>
  );
}
