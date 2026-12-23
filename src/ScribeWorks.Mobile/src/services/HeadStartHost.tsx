import { useEffect } from 'react';
import { rnHostEnv } from '../lockedSync/rnEnv';
import type { HeadStartRunner } from '../core/headStart/HeadStart';
import { useServices } from './ServicesProvider';

// The runners already started, so a second mount in the same runtime does not start another.
const started = new WeakSet<HeadStartRunner>();

// Starts the head start once for this runtime. Renders nothing.
export function HeadStartHost() {
  const { headStarts } = useServices();
  useEffect(() => {
    if (started.has(headStarts)) return;
    started.add(headStarts);
    headStarts.start(rnHostEnv);
  }, [headStarts]);
  return null;
}
