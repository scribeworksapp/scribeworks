import NetInfo from '@react-native-community/netinfo';
import { useEffect } from 'react';
import { AppState } from 'react-native';
import { attachBackgroundCopy } from '../plaud/background/startBackgroundCopy';
import { isHostedPipeline } from './pipeline';
import { useServices } from './ServicesProvider';

// Runs the pipeline at launch and whenever something it waits on changes. Renders nothing.
export function PipelineHost() {
  const { pipeline, repo, power, session, deviceSources } = useServices();

  useEffect(() => {
    const kick = () => pipeline.kick();
    const setActive = (active: boolean) => {
      if (isHostedPipeline(pipeline)) pipeline.setActive(active);
    };
    setActive(AppState.currentState !== 'background');
    void pipeline.resume();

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
      setActive(state !== 'background');
      if (state === 'active') kick();
    });
    const unsubscribePower = power.subscribe(kick);
    const unsubscribeNetwork = NetInfo.addEventListener(kick);
    const unsubscribeSession = session.subscribe(kick);
    const detachBackgroundCopy = attachBackgroundCopy(deviceSources);

    return () => {
      unsubscribeRepo();
      appState.remove();
      unsubscribePower();
      unsubscribeNetwork();
      unsubscribeSession();
      detachBackgroundCopy();
    };
  }, [pipeline, repo, power, session, deviceSources]);

  return null;
}
