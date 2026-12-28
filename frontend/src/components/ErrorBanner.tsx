export function ErrorBanner({
  message,
  onDismiss,
}: {
  message: string | null;
  onDismiss?: () => void;
}) {
  if (!message) return null;
  return (
    <div className="banner banner--error" role="alert">
      <span className="banner-icon" aria-hidden="true">❌</span>
      <span className="banner-body">{message}</span>
      {onDismiss && (
        <button className="banner-dismiss" onClick={onDismiss} aria-label="Dismiss error">×</button>
      )}
    </div>
  );
}
