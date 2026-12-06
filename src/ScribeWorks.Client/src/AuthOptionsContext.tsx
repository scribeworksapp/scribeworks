import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { getAuthOptions } from './api/authOptions';
import type { AuthOptions } from './api/authOptionsTypes';

export type AuthOptionsStatus = 'loading' | 'loaded' | 'failed';

type AuthOptionsState = { options: AuthOptions | null; status: AuthOptionsStatus };

const AuthOptionsContext = createContext<AuthOptionsState>({ options: null, status: 'loading' });

// Loads GET /api/auth/options once for the whole app, signed in or not (C9a). Nobody else fetches it.
export function AuthOptionsProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<AuthOptionsState>({ options: null, status: 'loading' });
  const requested = useRef(false);

  useEffect(() => {
    if (requested.current) return;
    requested.current = true;
    getAuthOptions().then(
      (loaded) =>
        setState(
          loaded ? { options: loaded, status: 'loaded' } : { options: null, status: 'failed' },
        ),
      () => setState({ options: null, status: 'failed' }),
    );
  }, []);

  return <AuthOptionsContext.Provider value={state}>{children}</AuthOptionsContext.Provider>;
}

// The server's sign-in options, or null until they have loaded (or when the request failed).
export function useAuthOptions(): AuthOptions | null {
  return useContext(AuthOptionsContext).options;
}

// Tells loading from failed, which useAuthOptions() cannot: both read null there.
export function useAuthOptionsStatus(): AuthOptionsStatus {
  return useContext(AuthOptionsContext).status;
}
