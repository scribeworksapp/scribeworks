import { useEffect } from 'react';
import { startLockedSync } from '../lockedSync/host';
import { useServices } from './ServicesProvider';

// Starts the locked-sync host once for this runtime. Renders nothing.
export function LockedSyncHost() {
  const services = useServices();
  useEffect(() => {
    startLockedSync(services);
  }, [services]);
  return null;
}
