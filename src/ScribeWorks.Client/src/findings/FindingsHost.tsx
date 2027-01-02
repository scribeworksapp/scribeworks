import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react';
import { findingsApi } from '../api/findings';
import { useMe } from '../SignInGate';
import { FindingsContext } from './FindingsContext';
import { startFindings, stopFindings } from './track';

// Starts counting once an approved person is signed in, if the server says so. A failed read starts nothing. The admin's
// switch calls refresh, so this page follows it at once; other open pages follow when they are loaded again.
export function FindingsHost({ children }: { children: ReactNode }) {
  const approved = useMe()?.state === 'approved';
  const [tellAdmin, setTellAdmin] = useState(false);

  const refresh = useCallback(async () => {
    try {
      const view = await findingsApi.get();
      if (view.start) startFindings(view.start);
      else stopFindings();
      setTellAdmin(view.tellAdmin);
    } catch {
      // Counting is never worth an error on the page.
    }
  }, []);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- the state is set after the request, not in the effect.
    if (approved) void refresh();
  }, [approved, refresh]);

  const noticeSeen = useCallback(() => {
    setTellAdmin(false);
    findingsApi.noticeSeen().catch(() => {});
  }, []);

  const value = useMemo(
    () => ({ tellAdmin, noticeSeen, refresh }),
    [tellAdmin, noticeSeen, refresh],
  );
  return <FindingsContext.Provider value={value}>{children}</FindingsContext.Provider>;
}
