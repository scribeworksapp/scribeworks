import { useState } from 'react';
import { ToastProvider, useToast } from './Toast';

function Buttons() {
  const toast = useToast();
  const [undone, setUndone] = useState(0);
  return (
    <div>
      <button
        type="button"
        onClick={() =>
          toast.show({
            message: 'Moved',
            action: { label: 'Undo', onClick: () => setUndone((n) => n + 1) },
          })
        }
      >
        First
      </button>
      <button type="button" onClick={() => toast.show({ message: 'Second one', durationMs: 300 })}>
        Second
      </button>
      <output aria-label="undone">{undone}</output>
    </div>
  );
}

// Mounts the provider and two buttons that raise toasts, for the component test.
export function ToastStory() {
  return (
    <ToastProvider>
      <Buttons />
    </ToastProvider>
  );
}
