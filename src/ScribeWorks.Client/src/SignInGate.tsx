import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { api } from './api/client';
import type { Me } from './api/meTypes';

const MeContext = createContext<Me | null>(null);

// Loads GET /api/me once for the whole app. It is anonymous-safe (never 401).
export function MeProvider({ children }: { children: ReactNode }) {
  const [me, setMe] = useState<Me | null>(null);
  const requested = useRef(false);

  useEffect(() => {
    if (requested.current) return;
    requested.current = true;
    void api.get<Me>('/api/me').then(setMe);
  }, []);

  return <MeContext.Provider value={me}>{children}</MeContext.Provider>;
}

// The signed-in person, or null until /api/me has loaded.
export function useMe(): Me | null {
  return useContext(MeContext);
}

// Guards the signed-in pages.
export function RequireSignIn({ children }: { allowPending?: boolean; children: ReactNode }) {
  // TODO: route on /api/me: signed out → /sign-in?returnTo=, pending → /pending unless allowPending
  return <>{children}</>;
}
