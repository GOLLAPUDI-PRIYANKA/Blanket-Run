export function AlertBanner({ message, onDismiss }: { message: string; onDismiss?: () => void }) {
  if (!message) return null;
  return (
    <div className="banner banner--alert" role="alert">
      <span className="banner-icon" aria-hidden="true">⚠️</span>
      <span className="banner-body">{message}</span>
      {onDismiss && (
        <button className="banner-dismiss" onClick={onDismiss} aria-label="Dismiss alert">×</button>
      )}
    </div>
  );
}
