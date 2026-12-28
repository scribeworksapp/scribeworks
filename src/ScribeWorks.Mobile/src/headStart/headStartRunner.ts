import type { LiveAudio } from '../../modules/lock-card';
import { LIVE_WINDOW_MS } from '../core/headStart/HeadStart';
import type { HeadStart, HeadStartRunner } from '../core/headStart/HeadStart';
import type { LiveTranscription } from '../core/headStart/LiveJobs';
import { APART_SECONDS, APART_THRESHOLD, JOIN_THRESHOLD } from '../core/speakers/speakerTuning';
import { joinWindows } from '../core/speakers/speakerJoin';
import { cutTurnsFor } from '../core/speakers/speakerVersion';
import type { RecorderStatus } from '../../modules/lock-card';
import type { HostEnv } from '../lockedSync/host';
import type { HeadStartsDeps } from '../services/headStarts';

// One recording's work in this runtime.
interface Rec {
  id: string;
  audio: LiveAudio | null;
  hs: HeadStart | null;
  // The store has been asked for an earlier record of this recording.
  looked: boolean;
  stopped: boolean;
  cleared: boolean;
  // A job threw, or the store failed.
  dead: boolean;
  // A different model was selected: windows go on, transcription does not.
  noTranscribe: boolean;
  transcription: LiveTranscription | null;
  // The recorder no longer shows this recording and has not said it was stopped (a discard, so far as known).
  left: boolean;
  // The end of the last advance that ran to its end.
  takenToMs: number;
  loop: Promise<void> | null;
  again: boolean;
  // Store writes in order, so a late save can never come after a clear.
  chain: Promise<void>;
  wasCleared: Promise<void>;
  markCleared(): void;
}

const abortError = () => new DOMException('Aborted', 'AbortError');

function untilAborted<T>(work: Promise<T>, signal: AbortSignal): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const onAbort = () => reject(abortError());
    signal.addEventListener('abort', onAbort, { once: true });
    work.then(resolve, reject).finally(() => signal.removeEventListener('abort', onAbort));
  });
}

const messageOf = (error: unknown) => (error instanceof Error ? error.message : 'unknown error');

export function createHeadStartRunner(deps: HeadStartsDeps): HeadStartRunner {
  const { lockCard, repo, rules, jobs, store, models, speakerModels, speakerSettings } = deps;
  const recs = new Map<string, Rec>();
  // The recording the recorder last said was running.
  let current: string | null = null;

  const entry = (id: string): Rec => {
    let rec = recs.get(id);
    if (!rec) {
      let markCleared: () => void = () => undefined;
      rec = {
        id,
        audio: null,
        hs: null,
        looked: false,
        stopped: false,
        cleared: false,
        dead: false,
        left: false,
        noTranscribe: false,
        transcription: null,
        takenToMs: 0,
        loop: null,
        again: false,
        chain: Promise.resolve(),
        wasCleared: new Promise<void>((resolve) => (markCleared = resolve)),
        markCleared: () => markCleared(),
      };
      recs.set(id, rec);
    }
    return rec;
  };

  const going = (rec: Rec) => !rec.stopped && !rec.cleared && !rec.dead && !rec.left;

  const fail = (rec: Rec, error: unknown) => {
    if (rec.dead) return;
    rec.dead = true;
    console.warn(`Head start stopped: ${messageOf(error)}`);
  };

  // Writes what the recording holds now, unless clear came first. False when the store failed.
  const persist = async (rec: Rec): Promise<boolean> => {
    if (!rec.hs) return true;
    // Windows and pieces are replaced, never changed in place, so this copy keeps what is true now.
    const snapshot = { ...rec.hs };
    const write = rec.chain.then(() => store.save(snapshot));
    rec.chain = write.catch(() => undefined);
    try {
      await write;
      return true;
    } catch (error) {
      fail(rec, error);
      return false;
    }
  };

  const clear = async (id: string): Promise<void> => {
    const rec = entry(id);
    rec.cleared = true;
    rec.hs = null;
    rec.transcription = null;
    rec.markCleared();
    const erase = rec.chain.then(() => store.clear(id));
    rec.chain = erase.catch(() => undefined);
    try {
      await erase;
    } catch (error) {
      console.warn(`Head start not cleared: ${messageOf(error)}`);
    }
  };

  // Whether speakers are on and their models are on the phone, asked at the time of the choice.
  const speakersUsable = () =>
    speakerSettings.get().onPhone &&
    speakerModels.state(speakerModels.selectedId()).status === 'ready';

  // Loads an earlier record or starts a new one. False when there is no record to work on.
  const prepare = async (rec: Rec): Promise<boolean> => {
    if (rec.hs) return true;
    if (!rec.looked) {
      rec.looked = true;
      try {
        rec.hs = await store.load(rec.id);
      } catch (error) {
        fail(rec, error);
        return false;
      }
      if (rec.hs) rec.takenToMs = rec.hs.coveredToMs;
    }
    if (!going(rec)) return false;
    rec.hs ??= {
      version: 1,
      recordingId: rec.id,
      cut: speakersUsable() ? 'turns' : 'none',
      windows: [],
      modelId: models.selectedId(),
      pieces: [],
      coveredToMs: 0,
      decodeMs: 0,
      vocabularyHints: false,
    };
    return true;
  };

  const findSpeakers = async (rec: Rec, hs: HeadStart, audio: LiveAudio): Promise<boolean> => {
    const index = hs.windows.length;
    const window = { index, startMs: index * LIVE_WINDOW_MS, endMs: (index + 1) * LIVE_WINDOW_MS };
    let found;
    try {
      found = await jobs.findSpeakers(
        { uri: audio.uri, dataOffset: audio.dataOffset },
        window,
        () => going(rec) && rules.mayRun(),
      );
    } catch (error) {
      fail(rec, error);
      return false;
    }
    if (!found) return false;
    hs.windows = [...hs.windows, found];
    return persist(rec);
  };

  const advance = async (
    rec: Rec,
    hs: HeadStart,
    audio: LiveAudio,
    toMs: number,
    cutAtTurns: boolean,
  ): Promise<boolean> => {
    rec.transcription ??= jobs.transcription(hs.modelId, hs.coveredToMs);
    const turns = cutAtTurns
      ? joinWindows(hs.windows, {
          threshold: JOIN_THRESHOLD,
          apartSeconds: APART_SECONDS,
          apartThreshold: APART_THRESHOLD,
          numClusters: null,
          minShare: 0,
          minSeconds: 0,
        }).turns
      : undefined;
    const cutTurns = cutAtTurns
      ? cutTurnsFor(hs.modelId, hs.windows, { numClusters: null, minShare: 0, minSeconds: 0 })
      : undefined;
    // Between native's Stop and its event the recorder answers for another recording, and so does languages().
    if (lockCard.getStatus().id !== rec.id) return false;
    // Read with nothing awaited since the round checked the recording is going.
    const languages = deps.languages();
    let askedNo = false;
    const keepGoing = () => {
      const yes = going(rec) && lockCard.getStatus().id === rec.id && rules.mayRun();
      if (!yes) askedNo = true;
      return yes;
    };
    let result;
    try {
      result = await rec.transcription.advance({
        audio: { uri: audio.uri, dataOffset: audio.dataOffset },
        toMs,
        turns,
        cutTurns,
        languages,
        keepGoing,
      });
    } catch (error) {
      fail(rec, error);
      return false;
    }
    if (askedNo) rec.transcription = null;
    const changed = result.pieces.length > 0 || result.coveredToMs !== hs.coveredToMs;
    hs.pieces = [...hs.pieces, ...result.pieces];
    hs.coveredToMs = result.coveredToMs;
    hs.decodeMs += result.decodeMs;
    hs.vocabularyHints = hs.vocabularyHints || result.vocabularyHints;
    if (!askedNo) rec.takenToMs = toMs;
    if (changed && !(await persist(rec))) return false;
    return !askedNo;
  };

  // One job, the first that applies. True when it ran and there may be more.
  const round = async (rec: Rec): Promise<boolean> => {
    if (!going(rec)) return false;
    await rules.refresh();
    await Promise.all([models.whenLoaded(), speakerModels.whenLoaded(), speakerSettings.ready]);
    if (!going(rec) || !rules.mayRun()) return false;
    if (!(await prepare(rec))) return false;
    const { hs, audio } = rec;
    if (!hs || !audio || !going(rec)) return false;
    if (hs.modelId !== models.selectedId()) rec.noTranscribe = true;

    if (
      hs.cut === 'turns' &&
      speakersUsable() &&
      audio.readyMs >= (hs.windows.length + 1) * LIVE_WINDOW_MS
    ) {
      return findSpeakers(rec, hs, audio);
    }
    if (rec.noTranscribe) return false;
    if (hs.cut === 'turns') {
      const last = hs.windows[hs.windows.length - 1];
      if (last && last.endMs > rec.takenToMs) return advance(rec, hs, audio, last.endMs, true);
      return false;
    }
    const full = Math.floor(audio.readyMs / LIVE_WINDOW_MS) * LIVE_WINDOW_MS;
    if (full > rec.takenToMs) return advance(rec, hs, audio, full, false);
    return false;
  };

  const run = (rec: Rec) => {
    if (rec.loop) {
      rec.again = true;
      return;
    }
    rec.loop = (async () => {
      try {
        for (;;) {
          rec.again = false;
          const worked = await round(rec);
          if (!worked && !rec.again) break;
        }
      } catch (error) {
        fail(rec, error);
      } finally {
        rec.loop = null;
        if (rec.stopped) {
          rec.hs = null;
          rec.transcription = null;
        }
      }
    })();
  };

  const onLiveAudio = (audio: LiveAudio) => {
    const rec = entry(audio.id);
    if (rec.stopped || rec.cleared) return;
    rec.audio = audio;
    run(rec);
  };

  // The recording has gone without a stop, unless the recorder still has it or holds its stop for the app.
  const settle = async (id: string) => {
    const rec = recs.get(id);
    if (!rec || rec.stopped || rec.cleared) return;
    try {
      if (lockCard.getStatus().id === id) {
        rec.left = false;
        return;
      }
      const stops = await lockCard.pendingStops();
      if (stops.some((stop) => stop.id === id)) return;
    } catch {
      return;
    }
    if (rec.stopped || rec.cleared) return;
    await clear(id);
  };

  const onStatus = (status: RecorderStatus) => {
    const before = current;
    current = status.phase === 'idle' ? null : status.id;
    if (before && before !== current) {
      const rec = recs.get(before);
      // No job starts on a recording that has gone, while it is checked whether it has.
      if (rec) rec.left = true;
      void settle(before);
    }
  };

  // A record belongs to a recording that is running, a copy, a pending stop or a row, looked for in the order a
  // recording moves through them.
  const cleanUp = async () => {
    let ids: string[];
    try {
      ids = await store.ids();
    } catch (error) {
      console.warn(`Head start records not listed: ${messageOf(error)}`);
      return;
    }
    for (const id of ids) {
      try {
        if (lockCard.getStatus().id === id) continue;
        if ((await lockCard.liveCopies()).some((copy) => copy.id === id)) continue;
        if ((await lockCard.pendingStops()).some((stop) => stop.id === id)) continue;
        if (await repo.hasExternalId('mic', id)) continue;
      } catch {
        continue;
      }
      await clear(id);
    }
  };

  return {
    start(env: HostEnv) {
      const stopRules = rules.start(env);
      const subscriptions = [
        lockCard.addListener('onLiveAudio', onLiveAudio),
        lockCard.addListener('onLiveAudioEnded', ({ id, reason }) => {
          console.warn(`Head start copy of ${id} ended: ${reason}`);
          void clear(id);
        }),
        lockCard.addListener('onStopped', ({ id }) => {
          const rec = recs.get(id);
          if (!rec) return;
          rec.stopped = true;
          if (!rec.loop) {
            rec.hs = null;
            rec.transcription = null;
          }
        }),
        lockCard.addListener('onStatus', onStatus),
      ];
      const status = lockCard.getStatus();
      if (status.phase !== 'idle') current = status.id;
      const open = lockCard.getLiveAudio();
      if (open) onLiveAudio(open);
      void cleanUp();
      return () => {
        subscriptions.forEach((subscription) => subscription.remove());
        stopRules();
      };
    },

    async finish(recordingId, signal) {
      if (signal.aborted) throw abortError();
      const rec = recs.get(recordingId);
      if (rec) {
        const idle = (async () => {
          while (rec.loop) await rec.loop;
        })();
        await untilAborted(Promise.race([idle, rec.wasCleared]), signal);
        if (rec.cleared) return null;
        await rec.chain;
        if (rec.cleared) return null;
      }
      try {
        return await store.load(recordingId);
      } catch (error) {
        console.warn(`Head start not read: ${messageOf(error)}`);
        return null;
      }
    },

    clear,
  };
}
