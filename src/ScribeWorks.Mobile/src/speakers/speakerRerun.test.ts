import { describe, expect, it } from 'vitest';
import { createMemoryRepo } from '../core/recordings/memoryRepo';
import { rowWithSpeakers } from '../core/recordings/speakerRows.fixture';
import type { LocalRecording, PhoneSpeakers } from '../core/recordings/types';
import { createFakeSpeakersApi } from '../core/speakers/fakeSpeakersApi';
import type { WindowResult } from '../core/speakers/Diarizer';
import { createMemoryWindowStore } from '../core/speakers/memoryWindowStore';
import { joinWindows } from '../core/speakers/speakerJoin';
import {
  FOLD_MIN_SECONDS,
  FOLD_MIN_SHARE,
  APART_SECONDS,
  APART_THRESHOLD,
  JOIN_THRESHOLD,
} from '../core/speakers/speakerTuning';
import { windowsFourSpeakers } from '../core/speakers/windows.fixture';
import { ApiFailure } from '../core/upload/RecordingsApi';
import { createFakeRecordingsApi } from '../core/upload/fakeUpload';
import { golden, shapeDiff } from '../upload/goldenShape';
import { carryNames, createSpeakerRerun, phoneSpeakersRequest } from './speakerRerun';
import { createFakeVoicePrintStore } from '../core/voice/fakeVoicePrintStore';
import type { StoredPrint } from '../core/voice/types';
import { ownerPrint } from './ownerPrint.fixture';

const MIN = 60_000;

async function setup(
  options: {
    serverId?: string;
    audioUploaded?: boolean;
    audioUri?: string | null;
    print?: StoredPrint;
    owner?: PhoneSpeakers['owner'];
    // A recording finished earlier: its saved windows, and the join settings and names it has.
    finished?: {
      windows: WindowResult[];
      apartThreshold: number;
      names: Record<number, string>;
    };
  } = {},
) {
  const repo = createMemoryRepo({ now: () => '2026-12-05T00:00:00Z' });
  const row = rowWithSpeakers('done', {
    audioUri: options.audioUri === undefined ? 'file:///a.m4a' : options.audioUri,
    audioUploaded: options.audioUploaded ?? false,
  });
  const { recording } = await repo.add({
    sourceKind: row.sourceKind,
    sourceName: row.sourceName,
    externalId: row.externalId,
    title: row.title,
    recordedAt: row.recordedAt,
    durationMs: row.durationMs,
    audioUri: row.audioUri,
    mimeType: row.mimeType,
    stage: 'uploaded',
  });
  const id = recording.id;
  const windows = createMemoryWindowStore();
  const saved = options.finished?.windows ?? windowsFourSpeakers;
  for (const w of saved) await windows.append(id, w);
  const first = joinWindows(saved, {
    threshold: JOIN_THRESHOLD,
    apartSeconds: APART_SECONDS,
    apartThreshold: options.finished?.apartThreshold ?? APART_THRESHOLD,
    numClusters: null,
    minShare: FOLD_MIN_SHARE,
    minSeconds: FOLD_MIN_SECONDS,
  });
  await repo.saveTurns(id, first.turns);
  const lines = Array.from({ length: 25 }, (_, i) => ({
    startMs: i * MIN,
    endMs: (i + 1) * MIN,
    text: `line ${i}`,
  }));
  await repo.appendSegments(id, lines);
  const speakers: PhoneSpeakers = {
    ...(row.speakers as PhoneSpeakers),
    where: 'phone',
    engine: 'pyannote-segmentation-3.0',
    count: first.count,
    names: options.finished?.names ?? { 1: 'Ann', 2: 'Bo', 3: 'Cy', 4: 'Di' },
    ...(options.owner === undefined ? {} : { owner: options.owner }),
  };
  await repo.update(id, {
    speakers,
    audioUploaded: row.audioUploaded,
    audioUri: row.audioUri,
    ...(options.serverId ? { serverId: options.serverId } : {}),
  });
  const api = createFakeRecordingsApi();
  const speakersApi = createFakeSpeakersApi();
  const rerun = createSpeakerRerun({
    repo,
    windows,
    api,
    speakers: speakersApi,
    voicePrints: createFakeVoicePrintStore(options.print),
    phoneName: 'Pixel 9',
  });
  return { repo, id, api, speakersApi, rerun, first, lines };
}

describe('speakerRerun', () => {
  it('4 to 3 keeps names by overlap', async () => {
    const { repo, id, rerun, first } = await setup();
    expect(first.count).toBe(4);
    await rerun.rerun(id, 3);
    const rec = (await repo.get(id)) as LocalRecording;
    expect(rec.speakers?.count).toBe(3);
    expect(rec.speakers?.expected).toBe(3);
    const names = Object.values(rec.speakers?.names ?? {});
    expect(names).toHaveLength(3);
    expect(new Set(names).size).toBe(3);
    expect(
      Object.keys(rec.speakers?.names ?? {}).every((n) => Number(n) >= 1 && Number(n) <= 3),
    ).toBe(true);
    // Every new speaker's name belongs to the old speaker that overlaps it most.
    const oldNames = { 1: 'Ann', 2: 'Bo', 3: 'Cy', 4: 'Di' } as Record<number, string>;
    expect(await repo.turns(id)).not.toEqual(first.turns);
    expect(rec.speakers?.names).toEqual(carryNames(oldNames, first.turns, await repo.turns(id)));
  });

  it('Auto splits similar voices and the name stays with the larger share', async () => {
    // Two voices 0.65 alike in one window. The one who speaks second talks longer, so keeps the earlier name.
    const window0: WindowResult = {
      index: 0,
      startMs: 0,
      endMs: 25 * MIN,
      turns: [
        { startMs: 0, endMs: 10 * MIN, local: 0 },
        { startMs: 10 * MIN, endMs: 25 * MIN, local: 1 },
      ],
      speakers: [
        { local: 0, centroid: [1, 0], speechMs: 10 * MIN },
        { local: 1, centroid: [0.65, Math.sqrt(1 - 0.65 ** 2)], speechMs: 15 * MIN },
      ],
    };
    // Finished without the rule: one speaker, named.
    const { repo, id, rerun, first } = await setup({
      finished: { windows: [window0], apartThreshold: JOIN_THRESHOLD, names: { 1: 'Ann' } },
    });
    expect(first.count).toBe(1);

    await rerun.rerun(id, 'auto');

    const rec = (await repo.get(id)) as LocalRecording;
    expect(rec.speakers?.count).toBe(2);
    expect(rec.speakers?.names).toEqual({ 2: 'Ann' });
    expect((await repo.segments(id)).map((s) => s.speaker)).toEqual([
      ...Array<number>(10).fill(1),
      ...Array<number>(15).fill(2),
    ]);
  });

  it('carry-over: the larger overlap keeps a shared new speaker', () => {
    const old = [
      { startMs: 0, endMs: 10, speaker: 1 },
      { startMs: 10, endMs: 12, speaker: 2 },
      { startMs: 12, endMs: 20, speaker: 3 },
    ];
    const next = [
      { startMs: 0, endMs: 10, speaker: 1 },
      { startMs: 10, endMs: 20, speaker: 2 },
    ];
    expect(carryNames({ 1: 'A', 2: 'B', 3: 'C' }, old, next)).toEqual({ 1: 'A', 2: 'C' });
  });

  it('does not re-transcribe', async () => {
    const { repo, id, rerun, lines } = await setup();
    await rerun.rerun(id, 3);
    const after = await repo.segments(id);
    expect(after.map((s) => s.text)).toEqual(lines.map((s) => s.text));
    expect(
      after.every((s) => typeof s.speaker === 'number' && s.speaker >= 1 && s.speaker <= 3),
    ).toBe(true);
  });

  it('uploaded pushes C6', async () => {
    const { id, rerun, api } = await setup({ serverId: 'server-9' });
    await rerun.rerun(id, 3);
    expect(api.phoneSpeakers).toHaveLength(1);
    const call = api.phoneSpeakers[0];
    expect(call?.serverId).toBe('server-9');
    expect(shapeDiff(call?.body, golden('speakers/phone-speakers-request.json'))).toEqual([]);
    expect(call?.body.speakers.expected).toBe(3);
    expect(call?.body.segments).toHaveLength(25);
    expect(call?.body.phoneName).toBe('Pixel 9');
  });

  it('phoneSpeakersRequest sends owner as given, or null', () => {
    const owner = { number: 2, score: 0.5, modelSha: 'b'.repeat(64) };
    const speakers = {
      state: 'done' as const,
      tries: 0,
      engine: 'pyannote-segmentation-3.0',
      expected: 3,
      count: 3,
      names: {},
      where: 'phone' as const,
    };

    expect(phoneSpeakersRequest('Pixel 9', { ...speakers, owner }, [], []).speakers.owner).toEqual(
      owner,
    );
    expect(phoneSpeakersRequest('Pixel 9', speakers, [], []).speakers.owner).toBeNull();
  });

  it('C6 failure rejects and keeps the local result', async () => {
    const { repo, id, rerun, api } = await setup({ serverId: 'server-9' });
    api.failPhoneSpeakersOnce = new ApiFailure('offline', 0, 'offline');
    await expect(rerun.rerun(id, 3)).rejects.toBeInstanceOf(ApiFailure);
    expect(((await repo.get(id)) as LocalRecording).speakers?.count).toBe(3);
    expect((await repo.turns(id)).every((t) => t.speaker <= 3)).toBe(true);
  });

  it('try again re-sends', async () => {
    const { id, rerun, api } = await setup({ serverId: 'server-9' });
    api.failPhoneSpeakersOnce = new ApiFailure('offline', 0, 'offline');
    await expect(rerun.rerun(id, 3)).rejects.toBeInstanceOf(ApiFailure);
    await rerun.rerun(id, 3);
    expect(api.phoneSpeakers).toHaveLength(2);
    expect(api.phoneSpeakers[1]?.body).toEqual(api.phoneSpeakers[0]?.body);
  });

  it('server path calls identify', async () => {
    const { repo, id, rerun, speakersApi } = await setup({
      serverId: 'server-9',
      audioUploaded: true,
      audioUri: null,
    });
    const rec = (await repo.get(id)) as LocalRecording;
    expect(rerun.where(rec)).toBe('server');
    await rerun.rerun(id, 'auto');
    expect(speakersApi.calls).toEqual([
      { method: 'identify', args: ['server-9', { keepFixes: true, expectedSpeakers: null }] },
    ]);
    await rerun.rerun(id, 2);
    expect(speakersApi.calls[1]?.args).toEqual([
      'server-9',
      { keepFixes: true, expectedSpeakers: 2 },
    ]);
  });

  it('where', async () => {
    const { repo, id, rerun } = await setup({ serverId: 'server-9' });
    const rec = (await repo.get(id)) as LocalRecording;
    expect(rerun.where(rec)).toBe('phone');
    expect(rerun.where({ ...rec, audioUri: null, audioUploaded: true })).toBe('server');
    expect(rerun.where({ ...rec, audioUri: null })).toBe('none');
  });

  it('Change people recomputes owner and the PUT body carries it', async () => {
    const { repo, id, rerun, api } = await setup({
      serverId: 'server-9',
      print: ownerPrint(),
      owner: { number: 4, score: 0.2, modelSha: 'old' },
    });

    await rerun.rerun(id, 3);

    const owner = ((await repo.get(id)) as LocalRecording).speakers?.owner;
    expect(owner).toMatchObject({ number: 1 });
    expect(owner?.number).not.toBe(4);
    expect(api.phoneSpeakers[0]?.body.speakers.owner).toEqual(owner);
  });

  it('a server-path rerun leaves owner alone', async () => {
    const owner = { number: 2, score: 0.7, modelSha: 'sha' };
    const { repo, id, rerun } = await setup({
      serverId: 'server-9',
      audioUploaded: true,
      audioUri: null,
      print: ownerPrint(),
      owner,
    });

    await rerun.rerun(id, 2);

    expect(((await repo.get(id)) as LocalRecording).speakers?.owner).toEqual(owner);
  });
  it("a colleague's name on the server's page is never sent as a name typed on the phone", async () => {
    const { id, rerun, api, speakersApi } = await setup({ serverId: 'server-9' });
    const page = golden('speakers/recording-page-speakers-shared-owner.json') as {
      speakers: { rows: { name: string | null; unmatch: string | null }[] };
    };
    const colleague = page.speakers.rows.find((r) => r.unmatch === 'them')?.name;
    expect(colleague).toBe('Lena Fischer');
    const asked: string[] = [];
    speakersApi.get = async (serverId) => {
      asked.push(serverId);
      return page as never;
    };

    await rerun.rerun(id, 3);

    const names = api.phoneSpeakers[0]?.body.speakers.names.map((n) => n.name) ?? [];
    expect(names).toHaveLength(3);
    expect(names.every((n) => ['Ann', 'Bo', 'Cy', 'Di'].includes(n))).toBe(true);
    expect(names).not.toContain(colleague);
    expect(asked).toEqual([]);
    expect(speakersApi.calls).toEqual([]);
  });

  it('a server-path rerun sends no names at all', async () => {
    const { id, rerun, speakersApi, api } = await setup({
      serverId: 'server-9',
      audioUploaded: true,
      audioUri: null,
    });

    await rerun.rerun(id, 'auto');

    expect(api.phoneSpeakers).toHaveLength(0);
    expect(Object.keys(speakersApi.calls[0]?.args[1] as object).sort()).toEqual([
      'expectedSpeakers',
      'keepFixes',
    ]);
  });
});
