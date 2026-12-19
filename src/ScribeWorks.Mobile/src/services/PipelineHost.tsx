import NetInfo from '@react-native-community/netinfo';
import { useEffect } from 'react';
import { AppState } from 'react-native';
import { attachBackgroundCopy } from '../plaud/background/startBackgroundCopy';
import { checkBluetoothAccess, onBluetoothGranted } from '../plaud/ble/bluetoothAccess';
import { getPlaudDeviceStore } from './deviceSources';
import { flushPendingNames } from '../speakers/flushPendingNames';
import { isWindowOpen } from '../lockedSync/host';
import { useServerCheckKick } from '../serverTranscription/useServerCheckKick';
import { isHostedPipeline } from './pipeline';
import { useServices } from './ServicesProvider';

// Runs the pipeline at launch and whenever something it waits on changes, and keeps the nearby-recorders scan going while
// the app is open. Renders nothing.
export function PipelineHost() {
  const {
    lockedSync,
    pipeline,
    mic,
    repo,
    power,
    thermal,
    session,
    deviceSources,
    speakers,
    pendingNames,
  } = useServices();

  useServerCheckKick(repo, pipeline);

  useEffect(() => {
    const kick = () => {
      pipeline.kick();
      // Names typed while offline go out when the phone is back, the app is opened or the session changes.
      flushPendingNames({ speakers, pendingNames }).catch(() => undefined);
    };
    const setActive = (active: boolean) => {
      if (isHostedPipeline(pipeline)) pipeline.setActive(active);
    };
    setActive(AppState.currentState !== 'background');
    void pipeline.resume();
    void mic.drain();

    // A stage's own progress writes also notify the repo, so only a row appearing or changing stage kicks.
    let seen: string | null = null;
    const unsubscribeRepo = repo.subscribe(() => {
      void repo.list().then((rows) => {
        const signature = rows.map((r) => `${r.id}:${r.stage}`).join('|');
        if (signature === seen) return;
        seen = signature;
        kick();
      });
    });
    const appState = AppState.addEventListener('change', (state) => {
      setActive(state !== 'background' || isWindowOpen(lockedSync));
      if (state === 'active') kick();
    });
    const unsubscribePower = power.subscribe(kick);
    const unsubscribeThermal = thermal.subscribe(kick);
    const unsubscribeNetwork = NetInfo.addEventListener(kick);
    const unsubscribeSession = session.subscribe(kick);
    const detachBackgroundCopy = attachBackgroundCopy(deviceSources);

    // The scan starts once a recorder is paired (iOS asks for Bluetooth the first time the radio is used) and Bluetooth
    // is allowed. A screen asks for access, never launch, so this also starts when access is granted or a recorder is
    // paired later.
    let watching: AbortController | null = null;
    const startWatch = () => {
      if (watching) return;
      const own = new AbortController();
      watching = own;
      const store = getPlaudDeviceStore();
      void store
        .hasPaired()
        .then((paired) => (paired ? checkBluetoothAccess() : undefined))
        .then((access) =>
          access?.granted && !own.signal.aborted ? store.watch(own.signal) : undefined,
        )
        .catch(() => undefined)
        .finally(() => {
          if (watching === own) watching = null;
        });
    };
    startWatch();
    const unsubscribeRegistry = deviceSources.subscribe(startWatch);
    const unsubscribeGranted = onBluetoothGranted(startWatch);

    return () => {
      unsubscribeRepo();
      appState.remove();
      unsubscribePower();
      unsubscribeThermal();
      unsubscribeNetwork();
      unsubscribeSession();
      detachBackgroundCopy();
      unsubscribeGranted();
      unsubscribeRegistry();
      watching?.abort();
      watching = null;
    };
  }, [
    lockedSync,
    pipeline,
    mic,
    repo,
    power,
    thermal,
    session,
    deviceSources,
    speakers,
    pendingNames,
  ]);

  return null;
}
