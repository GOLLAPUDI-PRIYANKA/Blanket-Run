import { TRANSPORT_CAPS, type TransportMode } from '../lib/transportCaps';

export { TRANSPORT_CAPS, type TransportMode };

const MODES: { value: TransportMode; icon: string; label: string }[] = [
  { value: 'foot', icon: '🚶', label: 'Foot' },
  { value: 'bike', icon: '🚲', label: 'Bike' },
  { value: 'car',  icon: '🚗', label: 'Car'  },
];

interface Props {
  value: TransportMode;
  onChange: (m: TransportMode) => void;
}

export function TransportModeSelect({ value, onChange }: Props) {
  return (
    <fieldset style={{ border: 'none', padding: 0 }}>
      <legend className="sr-only">Transport mode</legend>
      <div className="transport-pills" role="group" aria-label="Transport mode">
        {MODES.map(m => (
          <button
            key={m.value}
            type="button"
            role="radio"
            aria-checked={value === m.value}
            className={`transport-pill${value === m.value ? ' transport-pill--active' : ''}`}
            onClick={() => onChange(m.value)}
          >
            <span className="transport-pill-icon" aria-hidden="true">{m.icon}</span>
            <span>{m.label}</span>
            <span className="transport-pill-cap">max {TRANSPORT_CAPS[m.value]}</span>
          </button>
        ))}
      </div>
    </fieldset>
  );
}
