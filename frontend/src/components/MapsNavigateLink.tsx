export function MapsNavigateLink({
  lat, lng, label = 'Navigate',
}: {
  lat: number; lng: number; label?: string;
}) {
  const url = `https://www.google.com/maps/dir/?api=1&destination=${lat},${lng}`;
  return (
    <a className="btn btn--outline btn--sm btn--nav" href={url}
      target="_blank" rel="noopener noreferrer"
      aria-label={`Open ${label} in Google Maps`}>
      📍 {label}
    </a>
  );
}
