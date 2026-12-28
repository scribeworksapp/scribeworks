import type { RecordingsRepo } from '../core/recordings/RecordingsRepo';
import type { LocalRecording, PhoneSpeakers, SpeakerTurn } from '../core/recordings/types';
import type { SpeakerRerun } from '../core/speakers/SpeakerRerun';
import type { SpeakersApi } from '../core/speakers/SpeakersApi';
import type { SpeakerWindowStore } from '../core/speakers/SpeakerWindowStore';
import { joinWindows } from '../core/speakers/speakerJoin';
import {
  FOLD_MIN_SECONDS,
  FOLD_MIN_SHARE,
  APART_SECONDS,
  APART_THRESHOLD,
  JOIN_THRESHOLD,
} from '../core/speakers/speakerTuning';
import { speakerOf } from '../core/speakers/turnCut';
import { ownerOfRun } from './ownerOfRun';
import type { VoicePrintStore } from '../core/voice/VoicePrintStore';
import type { PhoneSpeakersRequest, RecordingsApi } from '../core/upload/RecordingsApi';

export interface SpeakerRerunDeps {
  repo: RecordingsRepo;
  windows: SpeakerWindowStore;
  api: RecordingsApi;
  speakers: SpeakersApi;
  // The owner's voice print on this phone, if any.
  voicePrints: VoicePrintStore;
  phoneName: string;
}

function overlapMs(a: SpeakerTurn, b: SpeakerTurn): number {
  return Math.max(0, Math.min(a.endMs, b.endMs) - Math.max(a.startMs, b.startMs));
}

// D14: each old number's name goes to the new speaker whose turns overlap the old speaker's turns most. When two old
// names pick the same new speaker, the larger overlap keeps it and the other name is dropped.
export function carryNames(
  names: Record<number, string>,
  oldTurns: SpeakerTurn[],
  newTurns: SpeakerTurn[],
): Record<number, string> {
  const picks: { old: number; next: number; ms: number }[] = [];
  for (const old of Object.keys(names).map(Number)) {
    const overlap = new Map<number, number>();
    for (const o of oldTurns.filter((t) => t.speaker === old))
      for (const n of newTurns) {
        const ms = overlapMs(o, n);
        if (ms > 0) overlap.set(n.speaker, (overlap.get(n.speaker) ?? 0) + ms);
      }
    let best: { next: number; ms: number } | null = null;
    for (const [next, ms] of overlap) if (!best || ms > best.ms) best = { next, ms };
    if (best) picks.push({ old, next: best.next, ms: best.ms });
  }
  picks.sort((a, b) => b.ms - a.ms || a.old - b.old);
  const carried: Record<number, string> = {};
  for (const pick of picks)
    if (carried[pick.next] === undefined) carried[pick.next] = names[pick.old] as string;
  return carried;
}

// C6's body for what the phone found.
export function phoneSpeakersRequest(
  phoneName: string,
  speakers: PhoneSpeakers,
  turns: SpeakerTurn[],
  lines: (number | null)[],
): PhoneSpeakersRequest {
  return {
    phoneName,
    speakers: {
      engine: speakers.engine as string,
      expected: speakers.expected,
      count: speakers.count,
      names: Object.entries(speakers.names)
        .map(([number, name]) => ({ number: Number(number), name }))
        .sort((a, b) => a.number - b.number),
      turns: turns.map((t) => ({ startMs: t.startMs, endMs: t.endMs, speaker: t.speaker })),
      owner: speakers.owner ?? null,
    },
    segments: lines,
  };
}

export function createSpeakerRerun(deps: SpeakerRerunDeps): SpeakerRerun {
  const { repo, windows, api, speakers, phoneName } = deps;
  return {
    // The windows are kept exactly while the audio is, so a finished phone result with its audio still there can re-join.
    where(rec: LocalRecording) {
      if (rec.speakers?.state === 'done' && rec.speakers.where === 'phone' && rec.audioUri)
        return 'phone';
      if (rec.audioUploaded && rec.serverId) return 'server';
      return 'none';
    },
    async rerun(recordingId, people) {
      const rec = await repo.get(recordingId);
      if (!rec) throw new Error('The recording is gone');
      const expected = people === 'auto' ? null : people;
      const where = this.where(rec);
      if (where === 'none') throw new Error('There is nothing to find speakers in');
      if (where === 'server') {
        await speakers.identify(rec.serverId as string, {
          keepFixes: true,
          expectedSpeakers: expected,
        });
        return;
      }
      const current = rec.speakers as NonNullable<LocalRecording['speakers']>;
      const saved = await windows.load(recordingId);
      if (saved.length === 0) throw new Error('The saved speaker windows are gone');
      const joined = joinWindows(saved, {
        threshold: JOIN_THRESHOLD,
        apartSeconds: APART_SECONDS,
        apartThreshold: APART_THRESHOLD,
        numClusters: expected,
        minShare: FOLD_MIN_SHARE,
        minSeconds: FOLD_MIN_SECONDS,
      });
      const names = carryNames(current.names, await repo.turns(recordingId), joined.turns);
      const lines = (await repo.segments(recordingId)).map((s) =>
        speakerOf(s.startMs, s.endMs, joined.turns),
      );
      await repo.saveTurns(recordingId, joined.turns);
      await repo.updateSegmentSpeakers(recordingId, lines);
      const owner = await ownerOfRun(saved, joined.speakerOf, deps.voicePrints);
      const next = { ...current, expected, count: joined.count, names, owner };
      await repo.update(recordingId, { speakers: next });
      if (!rec.serverId) return;
      await api.putPhoneSpeakers(
        rec.serverId,
        phoneSpeakersRequest(phoneName, next, joined.turns, lines),
      );
    },
  };
}
