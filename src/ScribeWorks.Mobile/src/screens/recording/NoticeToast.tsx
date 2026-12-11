import { useEffect } from 'react';
import { useToast } from '../../theme';

// Shows one toast when it mounts, then says it is done. It is mounted only when there is something to say, so a page
// that never toasts needs no toast provider above it.
export function NoticeToast({ text, onDone }: { text: string; onDone?: () => void }) {
  const toast = useToast();
  useEffect(() => {
    toast.show(text);
    onDone?.();
  }, [toast, text, onDone]);
  return null;
}
