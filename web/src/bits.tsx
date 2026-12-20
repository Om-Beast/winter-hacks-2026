import type { Urgency } from '../../backend/src/domain.ts';

type Part = { key: 'delivered' | 'incoming' | 'waiting' | 'gap'; name: string; value: number };

/** The woven bar: each stripe is as wide as the stock it stands for. */
export function Blanket({ parts, big }: { parts: Part[]; big?: boolean }) {
  const text = parts.map((p) => `${p.name}: ${p.value}`).join(', ');
  return (
    <div className={`blanket ${big ? 'big' : ''}`} role="img" aria-label={text} title={text}>
      {parts.filter((p) => p.value > 0).map((p) => <span key={p.key} className={p.key} style={{ flexGrow: p.value }} />)}
    </div>
  );
}

const URGENCY: Record<Urgency, string> = { critical: 'Critical', high: 'High need', normal: 'Steady need' };
export const UrgencyTag = ({ level }: { level: Urgency }) => (
  <span className={`urgency ${level}`}>
    <svg viewBox="0 0 12 12" width="12" height="12" aria-hidden="true">
      {['normal', 'high', 'critical'].map((l, i) => (
        <rect key={l} x={i * 4.4} y={8 - i * 4} width="3.2" height={4 + i * 4} opacity={i <= ['normal', 'high', 'critical'].indexOf(level) ? 1 : 0.28} />
      ))}
    </svg>
    {URGENCY[level]}
  </span>
);
