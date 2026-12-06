import type { ReactNode } from 'react';

// The dimmed page behind a dialog, and the dialog's place on it.
export function ModalFrame({ children }: { children: ReactNode }) {
  return (
    <div className="fixed inset-0 z-50 grid place-items-center overflow-y-auto bg-black/45 p-4">
      {children}
    </div>
  );
}
