export const TRANSPORT_CAPS = { foot: 5, bike: 15, car: 50 } as const;
export type TransportMode = keyof typeof TRANSPORT_CAPS;

export function TransportModeSelect({
  value,
  onChange,
}: {
  value: TransportMode;
  onChange: (m: TransportMode) => void;
}) {
  return (
    <label className="transport-select">
      <span>Transport</span>
      <select value={value} onChange={e => onChange(e.target.value as TransportMode)}>
        <option value="foot">🚶 Foot (max {TRANSPORT_CAPS.foot})</option>
        <option value="bike">🚲 Bike (max {TRANSPORT_CAPS.bike})</option>
        <option value="car">🚗 Car (max {TRANSPORT_CAPS.car})</option>
      </select>
    </label>
  );
}
