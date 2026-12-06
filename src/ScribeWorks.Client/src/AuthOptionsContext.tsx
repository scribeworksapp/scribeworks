import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { getAuthOptions } from './api/authOptions';
import type { AuthOptions } from './api/authOptionsTypes';

const AuthOptionsContext = createContext<AuthOptions | null>(null);

// Loads GET /api/auth/options once for the whole app, signed in or not (C9a). Nobody else fetches it.
export function AuthOptionsProvider({ children }: { children: ReactNode }) {
  const [options, setOptions] = useState<AuthOptions | null>(null);
  const requested = useRef(false);

  useEffect(() => {
    if (requested.current) return;
    requested.current = true;
    getAuthOptions().then(
      (loaded) => setOptions(loaded ?? null),
      () => {},
    );
  }, []);

  return <AuthOptionsContext.Provider value={options}>{children}</AuthOptionsContext.Provider>;
}

// The server's sign-in options, or null until they have loaded (or when the request failed).
export function useAuthOptions(): AuthOptions | null {
  return useContext(AuthOptionsContext);
}
