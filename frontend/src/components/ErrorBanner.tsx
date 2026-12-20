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
      ❌ {message}
      {onDismiss && (
        <button className="btn btn--dismiss" onClick={onDismiss}>×</button>
      )}
    </div>
  );
}
