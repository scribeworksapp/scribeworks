import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { Navigate, useLocation } from 'react-router-dom';
import { api, signInUrl } from './api/client';
import { AuthOptionsProvider, useAuthOptions, useAuthOptionsStatus } from './AuthOptionsContext';
import { NoIdentityPage } from './pages/NoIdentityPage';
import type { Me } from './api/meTypes';

const SIGNED_OUT: Me = {
  signedIn: false,
  name: null,
  email: null,
  photoUrl: null,
  state: null,
  isAdmin: false,
};

type MeState = {
  me: Me | null;
  // GET /api/me itself failed (network or server error). That is not "signed out".
  failed: boolean;
  retry: () => void;
  signOut: () => Promise<void>;
};

const MeContext = createContext<MeState>({
  me: null,
  failed: false,
  retry: () => {},
  signOut: async () => {},
});

// Loads GET /api/me once for the whole app. It is anonymous-safe (never 401).
export function MeProvider({ children }: { children: ReactNode }) {
  const [me, setMe] = useState<Me | null>(null);
  const [failed, setFailed] = useState(false);
  const requested = useRef(false);

  const load = useCallback(() => {
    setFailed(false);
    api.get<Me>('/api/me').then(setMe, () => setFailed(true));
  }, []);

  useEffect(() => {
    if (requested.current) return;
    requested.current = true;
    load();
  }, [load]);

  const signOut = useCallback(async () => {
    await api.post('/api/auth/sign-out');
    setMe(SIGNED_OUT);
  }, []);

  const value = useMemo(() => ({ me, failed, retry: load, signOut }), [me, failed, load, signOut]);
  return (
    <AuthOptionsProvider>
      <MeContext.Provider value={value}>{children}</MeContext.Provider>
    </AuthOptionsProvider>
  );
}

// The signed-in person, or null until /api/me has loaded.
export function useMe(): Me | null {
  return useContext(MeContext).me;
}

// Ends the session on the server, then the app sees a signed-out person.
export function useSignOut(): () => Promise<void> {
  return useContext(MeContext).signOut;
}

// Re-reads GET /api/me. It never answers 401, so a person whose session ended reads as signed out, and RequireSignIn
// sends them to sign in.
export function useRefreshMe(): () => void {
  return useContext(MeContext).retry;
}

// Guards the signed-in pages: signed out goes to sign-in (and comes back), pending waits on /pending
// unless the page allows it, approved gets the page.
export function RequireSignIn({
  allowPending,
  children,
}: {
  allowPending?: boolean;
  children: ReactNode;
}) {
  const { me, failed, retry } = useContext(MeContext);
  const options = useAuthOptions();
  const optionsStatus = useAuthOptionsStatus();
  const location = useLocation();

  if (failed) {
    return (
      <div role="alert" className="mx-auto mt-24 max-w-sm text-center">
        <p className="text-ink">We couldn&apos;t check whether you&apos;re signed in.</p>
        <button type="button" className="btn-signal mt-4" onClick={retry}>
          Try again
        </button>
      </div>
    );
  }
  if (!me) return null;
  if (!me.signedIn) {
    // Wait for the options: behind a proxy this is W17, never the sign-in page (C7).
    if (optionsStatus === 'failed') {
      // Without the options we can't tell Google from a proxy, so we guess neither.
      return (
        <div role="alert" className="mx-auto mt-24 max-w-sm text-center">
          <p className="text-ink">We couldn&apos;t reach the server to see how to sign you in.</p>
          <button
            type="button"
            className="btn-signal mt-4"
            onClick={() => window.location.reload()}
          >
            Try again
          </button>
        </div>
      );
    }
    if (!options) return null;
    if (options.mode === 'proxy' && options.proxy) {
      return <NoIdentityPage proxyName={options.proxy.name} refused={options.proxy.refused} />;
    }
    return <Navigate to={signInUrl(location.pathname + location.search)} replace />;
  }
  if (me.state === 'pending' && !allowPending) return <Navigate to="/pending" replace />;
  return <>{children}</>;
}
