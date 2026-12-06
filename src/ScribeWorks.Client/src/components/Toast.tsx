import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';

export type ToastOptions = {
  message: string;
  action?: { label: string; onClick: () => void };
  // How long it stays; 5000 when left out.
  durationMs?: number;
};

type Shown = ToastOptions & { id: number };
type Api = { show: (toast: ToastOptions) => void; dismiss: () => void };

const DEFAULT_MS = 5000;
const ToastContext = createContext<Api | null>(null);

// One toast at a time: showing a second replaces the first. The live region is always mounted, so a
// screen reader announces each new message politely.
export function ToastProvider({ children }: { children: ReactNode }) {
  const [toast, setToast] = useState<Shown | null>(null);
  const show = useCallback(
    (t: ToastOptions) => setToast((prev) => ({ ...t, id: (prev?.id ?? 0) + 1 })),
    [],
  );
  const dismiss = useCallback(() => setToast(null), []);
  const api = useMemo(() => ({ show, dismiss }), [show, dismiss]);

  useEffect(() => {
    if (!toast) return;
    const timer = setTimeout(dismiss, toast.durationMs ?? DEFAULT_MS);
    return () => clearTimeout(timer);
  }, [toast, dismiss]);

  return (
    <ToastContext.Provider value={api}>
      {children}
      <div
        role="status"
        aria-live="polite"
        className="pointer-events-none fixed inset-x-0 bottom-4 z-50 flex justify-center px-4"
      >
        {toast && (
          <div
            key={toast.id}
            className="panel pointer-events-auto flex items-center gap-3 px-4 py-2 text-meta text-ink shadow-lg"
          >
            <span>{toast.message}</span>
            {toast.action && (
              <button
                type="button"
                onClick={() => {
                  toast.action?.onClick();
                  dismiss();
                }}
                className="font-semibold text-signal"
              >
                {toast.action.label}
              </button>
            )}
          </div>
        )}
      </div>
    </ToastContext.Provider>
  );
}

export function useToast(): Api {
  const api = useContext(ToastContext);
  if (!api) throw new Error('useToast needs a ToastProvider above it');
  return api;
}
