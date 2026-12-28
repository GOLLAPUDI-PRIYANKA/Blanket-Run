import { TRANSPORT_CAPS, type TransportMode } from '../lib/transportCaps';

interface Props {
  mode: TransportMode;
  active: number;
}

export function CapacityBar({ mode, active }: Props) {
  const cap  = TRANSPORT_CAPS[mode];
  const pct  = Math.min((active / cap) * 100, 100);
  const full = active >= cap;
  const warn = pct >= 70;

  const fillClass = full ? 'capacity-bar-fill--full'
                 : warn ? 'capacity-bar-fill--warn'
                 : '';

  return (
    <div className="capacity-bar-wrap">
      <div className="capacity-bar-header">
        <span className="capacity-bar-label">Carrying capacity</span>
        <span className={`capacity-bar-count${full ? ' capacity-bar-count--full' : ''}`}>
          {active} / {cap} items
        </span>
      </div>
      <div
        className="capacity-bar-track"
        role="progressbar"
        aria-valuenow={active}
        aria-valuemax={cap}
        aria-label="Carry capacity"
      >
        <div className={`capacity-bar-fill ${fillClass}`} style={{ width: `${pct}%` }} />
      </div>
      {full && (
        <p className="capacity-bar-hint">At capacity — deliver an item before claiming more.</p>
      )}
    </div>
  );
}
