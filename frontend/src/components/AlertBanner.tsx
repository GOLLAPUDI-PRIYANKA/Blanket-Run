export function AlertBanner({ message }: { message: string }) {
  if (!message) return null;
  return <div className="banner banner--alert" role="alert">⚠️ {message}</div>;
}
