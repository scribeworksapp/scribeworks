import type { HostEnv } from '../lockedSync/host';
import { LIVE_IN_BACKGROUND, type HeadStartRules } from '../core/headStart/HeadStartRules';
import { headStartBlock } from '../core/headStart/headStartBlock';
import { PAUSE_BELOW_LEVEL } from '../speakers/diarizeStage';
import type { HeadStartRulesDeps } from '../services/headStartRules';

export function createHeadStartRules(deps: HeadStartRulesDeps): HeadStartRules {
  const { lockCard, settings, lockedSyncSettings, models, power, thermal } = deps;
  let env: HostEnv | null = null;
  let loaded = false;
  // True until the first answer, so nothing runs before the server has said.
  let serverTranscribes = true;
  let askedSeq = 0;
  let answeredSeq = 0;
  // What native was last told; undefined when it was never told or the last call failed.
  let sentToNative: boolean | undefined;
  let nativeQueue: Promise<void> = Promise.resolve();

  const selectedModel = () => models.catalog().find((model) => model.id === models.selectedId());
  const blocked = () => {
    const model = selectedModel();
    return !model || headStartBlock({ model, ramBytes: deps.ramBytes }) !== null;
  };
  const modelOnPhone = () => models.state(models.selectedId()).status === 'ready';

  const isOpen = (platform: HostEnv['platform'], appState: string) =>
    platform === 'ios' ? appState === 'active' : appState !== 'background';

  const mayRun = () => {
    if (!env || !loaded) return false;
    if (!settings.get().whileRecording || blocked() || !modelOnPhone() || serverTranscribes) {
      return false;
    }
    if (!power.charging && power.level < PAUSE_BELOW_LEVEL) return false;
    if (thermal.hot) return false;
    const locked = lockedSyncSettings.get();
    if (locked.onlyWhileCharging && !power.charging) return false;
    if (isOpen(env.platform, env.appState())) return true;
    return LIVE_IN_BACKGROUND[env.platform] && locked.transcribeWhileLocked;
  };

  const syncNative = () => {
    if (!loaded) return;
    const wanted = settings.get().whileRecording && !blocked() && !serverTranscribes;
    if (wanted === sentToNative) return;
    sentToNative = wanted;
    nativeQueue = nativeQueue.then(() =>
      lockCard.setLiveCopyEnabled(wanted).catch(() => {
        if (sentToNative === wanted) sentToNative = undefined;
      }),
    );
  };

  const askServer = async () => {
    const seq = ++askedSeq;
    try {
      const answer = await deps.serverWillTranscribe();
      if (seq < answeredSeq) return;
      answeredSeq = seq;
      serverTranscribes = answer;
    } catch {
      // A failed read keeps the last answer.
    }
  };

  return {
    start(hostEnv) {
      const mine = hostEnv;
      env = mine;
      let stopped = false;
      const onChange = () => {
        if (!stopped) syncNative();
      };
      const onServer = () => {
        void askServer().then(onChange);
      };
      const removers = [
        settings.subscribe(onChange),
        models.subscribe(onChange),
        deps.onServerChoice(onServer),
      ];
      void Promise.all([
        settings.ready,
        lockedSyncSettings.ready,
        models.whenLoaded(),
        askServer(),
      ]).then(
        () => {
          if (stopped) return;
          loaded = true;
          syncNative();
        },
        () => undefined,
      );
      return () => {
        stopped = true;
        removers.forEach((remove) => remove());
        if (env === mine) env = null;
      };
    },
    async refresh() {
      await Promise.all([power.refresh().catch(() => undefined), askServer()]);
      if (loaded && env) syncNative();
    },
    mayRun,
  };
}
