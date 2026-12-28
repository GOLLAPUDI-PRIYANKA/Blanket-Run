import { useState } from 'react';
import type { ToastKind, ToastMessage } from '../components/Toast';

export function useToast() {
  const [toasts, setToasts] = useState<ToastMessage[]>([]);

  function showToast(text: string, kind: ToastKind = 'info', durationMs = 3000) {
    const id = Date.now() + Math.random();
    setToasts(prev => [...prev, { id, text, kind }]);
    setTimeout(() => setToasts(prev => prev.filter(t => t.id !== id)), durationMs);
  }

  return { toasts, showToast };
}
