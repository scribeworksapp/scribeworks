import { beforeEach, describe, expect, it } from 'vitest';
import type { NewRecording, RecordingsRepo } from './RecordingsRepo';
import { turnsFourSpeakers } from './speakerRows.fixture';

function input(over: Partial<NewRecording> = {}): NewRecording {
  return {
    sourceKind: 'plaud',
    sourceName: 'Recorder',
    externalId: 'ext-1',
    title: 'Recorder · 5 Dec 07:15',
    recordedAt: '2026-12-05T07:15:00+07:00',
    durationMs: 60_000,
    audioUri: 'file:///a.ogg',
    mimeType: 'audio/ogg',
    ...over,
  };
}

// The suite every RecordingsRepo implementation passes.
export function describeRecordingsRepoContract(
  makeRepo: () => RecordingsRepo | Promise<RecordingsRepo>,
) {
  describe('RecordingsRepo contract', () => {
    let repo: RecordingsRepo;
    beforeEach(async () => {
      repo = await makeRepo();
    });

    it('add is idempotent on source kind and external id', async () => {
      const first = await repo.add(input());
      const second = await repo.add(input({ title: 'other' }));

      expect(first.created).toBe(true);
      expect(second.created).toBe(false);
      expect(second.recording.id).toBe(first.recording.id);
      expect(second.recording.title).toBe('Recorder · 5 Dec 07:15');
      expect((await repo.add(input({ sourceKind: 'file' }))).created).toBe(true);
    });

    it('add starts queued with no progress and not uploaded', async () => {
      const { recording } = await repo.add(input());

      expect(recording).toMatchObject({ stage: 'queued', progress: 0, audioUploaded: false });
    });

    it('repo contract: sendToWebhooks defaults to true and survives an update', async () => {
      const { recording } = await repo.add(input());
      expect(recording.sendToWebhooks).toBe(true);

      const off = await repo.update(recording.id, { sendToWebhooks: false });
      expect(off.sendToWebhooks).toBe(false);
      expect((await repo.get(recording.id))?.sendToWebhooks).toBe(false);
      expect((await repo.update(recording.id, { progress: 0.3 })).sendToWebhooks).toBe(false);

      const on = await repo.update(recording.id, { sendToWebhooks: true });
      expect(on.sendToWebhooks).toBe(true);
      expect((await repo.list())[0].sendToWebhooks).toBe(true);
    });

    it('bookmarks: a row added with bookmarksMs reads back the same; absent stays absent', async () => {
      const marked = await repo.add(input({ externalId: 'm', bookmarksMs: [4200, 17500] }));
      const plain = await repo.add(input({ externalId: 'p' }));

      expect((await repo.get(marked.recording.id))?.bookmarksMs).toEqual([4200, 17500]);
      expect((await repo.get(plain.recording.id))?.bookmarksMs).toBeUndefined();
      expect((await repo.update(marked.recording.id, { progress: 0.5 })).bookmarksMs).toEqual([
        4200, 17500,
      ]);
    });

    it('repoContract: startedFrom round-trips; absent stays absent', async () => {
      const locked = await repo.add(input({ externalId: 'l', startedFrom: 'lockScreen' }));
      const plain = await repo.add(input({ externalId: 'a' }));

      expect((await repo.get(locked.recording.id))?.startedFrom).toBe('lockScreen');
      expect((await repo.get(plain.recording.id))?.startedFrom).toBeUndefined();
      expect((await repo.update(locked.recording.id, { progress: 0.5 })).startedFrom).toBe(
        'lockScreen',
      );
    });

    it('speakers: a new row starts pending with nothing found', async () => {
      const { recording } = await repo.add(input());

      expect(recording.speakers).toEqual({
        state: 'pending',
        tries: 0,
        engine: null,
        expected: null,
        count: 0,
        names: {},
        where: null,
      });
      expect((await repo.get(recording.id))?.speakers).toEqual(recording.speakers);
    });

    it('speakers: an update round-trips the state, names and reason', async () => {
      const { recording } = await repo.add(input());
      const speakers = {
        ...recording.speakers!,
        state: 'skipped' as const,
        where: 'server' as const,
        reason: 'no_models' as const,
        names: { 1: 'Ana', 2: 'Bo' },
        error: 'x',
      };

      await repo.update(recording.id, { speakers });

      expect((await repo.get(recording.id))?.speakers).toEqual(speakers);
      expect((await repo.list())[0].speakers).toEqual(speakers);
    });

    it('speakers: turns round-trip in order and saving replaces them', async () => {
      const { recording } = await repo.add(input());
      expect(await repo.turns(recording.id)).toEqual([]);

      await repo.saveTurns(recording.id, turnsFourSpeakers);
      expect(await repo.turns(recording.id)).toEqual(turnsFourSpeakers);

      await repo.saveTurns(recording.id, turnsFourSpeakers.slice(0, 2));
      expect(await repo.turns(recording.id)).toEqual(turnsFourSpeakers.slice(0, 2));
    });

    it('speakers: segment speakers are absent until set, then read back by position', async () => {
      const { recording } = await repo.add(input());
      await repo.appendSegments(recording.id, [
        { startMs: 0, endMs: 1000, text: 'a' },
        { startMs: 1000, endMs: 2000, text: 'b' },
        { startMs: 2000, endMs: 3000, text: 'c' },
      ]);
      expect((await repo.segments(recording.id)).map((s) => s.speaker)).toEqual([
        undefined,
        undefined,
        undefined,
      ]);

      await repo.updateSegmentSpeakers(recording.id, [1, null, 2]);

      const lines = await repo.segments(recording.id);
      expect(lines.map((l) => l.speaker ?? null)).toEqual([1, null, 2]);
      expect(lines.map((l) => l.text)).toEqual(['a', 'b', 'c']);
      await expect(repo.updateSegmentSpeakers(recording.id, [1])).rejects.toThrow();
    });

    it('speakers: appended segments keep a speaker they carry', async () => {
      const { recording } = await repo.add(input());
      await repo.appendSegments(recording.id, [{ startMs: 0, endMs: 1000, text: 'a', speaker: 3 }]);

      expect((await repo.segments(recording.id))[0].speaker).toBe(3);
    });

    it('list is newest recordedAt first and filters by source', async () => {
      await repo.add(input({ externalId: 'a', recordedAt: '2026-12-01T08:00:00+07:00' }));
      await repo.add(input({ externalId: 'b', recordedAt: '2026-12-03T08:00:00+07:00' }));
      await repo.add(
        input({ externalId: 'c', sourceKind: 'mic', recordedAt: '2026-12-02T08:00:00+07:00' }),
      );

      expect((await repo.list()).map((r) => r.externalId)).toEqual(['b', 'c', 'a']);
      expect((await repo.list({ sourceKind: 'plaud' })).map((r) => r.externalId)).toEqual([
        'b',
        'a',
      ]);
      expect(await repo.list({ sourceKind: 'file' })).toEqual([]);
    });

    it('soft delete hides the row from list and keeps it from coming back', async () => {
      const { recording } = await repo.add(input());
      await repo.softDelete(recording.id);

      expect(await repo.list()).toEqual([]);
      expect((await repo.get(recording.id))?.deletedAt).toBeDefined();
      const again = await repo.add(input());
      expect(again.created).toBe(false);
      expect(await repo.list()).toEqual([]);
    });

    it('hasExternalId is true for a stored row, also a soft-deleted one', async () => {
      expect(await repo.hasExternalId('plaud', 'ext-1')).toBe(false);
      const { recording } = await repo.add(input());
      expect(await repo.hasExternalId('plaud', 'ext-1')).toBe(true);
      expect(await repo.hasExternalId('file', 'ext-1')).toBe(false);

      await repo.softDelete(recording.id);

      expect(await repo.list()).toEqual([]);
      expect(await repo.hasExternalId('plaud', 'ext-1')).toBe(true);
    });

    it('appendSegments keeps order and clearSegments empties', async () => {
      const { recording } = await repo.add(input());
      await repo.appendSegments(recording.id, [{ startMs: 0, endMs: 1000, text: 'one' }]);
      await repo.appendSegments(recording.id, [
        { startMs: 1000, endMs: 2000, text: 'two' },
        { startMs: 2000, endMs: 3000, text: 'three' },
      ]);

      expect((await repo.segments(recording.id)).map((s) => s.text)).toEqual([
        'one',
        'two',
        'three',
      ]);
      await repo.clearSegments(recording.id);
      expect(await repo.segments(recording.id)).toEqual([]);
    });

    it('update patches the row', async () => {
      const { recording } = await repo.add(input());
      const updated = await repo.update(recording.id, { stage: 'transcribing', progress: 0.5 });

      expect(updated).toMatchObject({ stage: 'transcribing', progress: 0.5, id: recording.id });
      expect(await repo.get(recording.id)).toEqual(updated);
    });

    it('uploadAudioOnce is false by default, then set and cleared by update', async () => {
      const { recording } = await repo.add(input());
      expect(recording.uploadAudioOnce ?? false).toBe(false);

      const set = await repo.update(recording.id, { uploadAudioOnce: true });
      expect(set.uploadAudioOnce).toBe(true);
      expect((await repo.get(recording.id))?.uploadAudioOnce).toBe(true);

      const cleared = await repo.update(recording.id, { uploadAudioOnce: false });
      expect(cleared.uploadAudioOnce ?? false).toBe(false);
      expect((await repo.get(recording.id))?.uploadAudioOnce ?? false).toBe(false);
    });

    it('languages: spans, the pending flag and line languages survive a round trip', async () => {
      const spans = [
        { fromMs: 0, codes: ['en', 'th'] },
        { fromMs: 767_000, codes: ['en'] },
      ];
      const { recording } = await repo.add(input({ languages: spans }));
      expect(recording.languages).toEqual(spans);
      expect(recording.transcriptPending).toBeUndefined();

      await repo.appendSegments(recording.id, [
        { startMs: 0, endMs: 500, text: 'สวัสดี', language: 'th' },
        { startMs: 500, endMs: 900, text: 'hello' },
      ]);
      const pending = await repo.update(recording.id, { transcriptPending: true });

      expect(pending.transcriptPending).toBe(true);
      expect((await repo.get(recording.id))?.languages).toEqual(spans);
      expect((await repo.get(recording.id))?.transcriptPending).toBe(true);
      expect(await repo.segments(recording.id)).toEqual([
        { startMs: 0, endMs: 500, text: 'สวัสดี', language: 'th' },
        { startMs: 500, endMs: 900, text: 'hello' },
      ]);
    });

    it('transcription: the run is kept, and a patch of undefined clears it', async () => {
      const { recording } = await repo.add(input());
      expect(recording.transcription).toBeUndefined();
      const run = { modelId: 'whisper-small', transcribingMs: 9, heatPauses: 1, batteryPauses: 2 };

      expect((await repo.update(recording.id, { transcription: run })).transcription).toEqual(run);
      expect((await repo.get(recording.id))?.transcription).toEqual(run);
      await repo.update(recording.id, { transcription: undefined });
      expect((await repo.get(recording.id))?.transcription).toBeUndefined();
    });

    it('languages: a patch can set the spans and clear transcriptPending, and clearSegments keeps them', async () => {
      const { recording } = await repo.add(input());
      expect(recording.languages).toBeUndefined();
      const spans = [{ fromMs: 0, codes: [] }];
      await repo.update(recording.id, { languages: spans, transcriptPending: true });

      const cleared = await repo.update(recording.id, { transcriptPending: false });
      expect(cleared.transcriptPending ?? false).toBe(false);
      expect((await repo.get(recording.id))?.transcriptPending ?? false).toBe(false);

      await repo.appendSegments(recording.id, [
        { startMs: 0, endMs: 1, text: 'x', language: 'en' },
      ]);
      await repo.clearSegments(recording.id);
      expect((await repo.get(recording.id))?.languages).toEqual(spans);
      expect(await repo.segments(recording.id)).toEqual([]);
    });

    it('rename accepts 1 to 200 characters and rejects the rest', async () => {
      const { recording } = await repo.add(input());

      expect((await repo.rename(recording.id, 'x')).title).toBe('x');
      expect((await repo.rename(recording.id, 'y'.repeat(200))).title).toHaveLength(200);
      await expect(repo.rename(recording.id, '')).rejects.toThrow();
      await expect(repo.rename(recording.id, '   ')).rejects.toThrow();
      await expect(repo.rename(recording.id, 'z'.repeat(201))).rejects.toThrow();
      expect((await repo.get(recording.id))?.title).toHaveLength(200);
    });

    it('server transcription: transcribeOn is kept from add, the server run is patched and cleared', async () => {
      const plain = await repo.add(input({ externalId: 'plain' }));
      expect(plain.recording.transcribeOn).toBeUndefined();
      expect(plain.recording.server).toBeUndefined();

      const transcribeOn = {
        where: 'server' as const,
        model: 'local/whisper-large-v3-turbo-int8',
        modelLabel: 'Whisper large-v3-turbo · int8',
      };
      const { recording } = await repo.add(input({ externalId: 'on-server', transcribeOn }));
      expect(recording.transcribeOn).toEqual(transcribeOn);

      const server = {
        state: 'running' as const,
        progressPct: 40,
        modelLabel: 'Whisper',
        checkAfter: 123,
      };
      expect((await repo.update(recording.id, { server })).server).toEqual(server);
      expect((await repo.get(recording.id))?.server).toEqual(server);
      expect((await repo.get(recording.id))?.transcribeOn).toEqual(transcribeOn);
      expect((await repo.update(recording.id, { stage: 'on_server' })).stage).toBe('on_server');
      await repo.update(recording.id, { server: undefined });
      expect((await repo.get(recording.id))?.server).toBeUndefined();
    });

    it('keeps the title the server had', async () => {
      const { recording } = await repo.add(input({ externalId: 'server-title' }));
      expect(recording.serverTitle).toBeUndefined();
      await repo.update(recording.id, { title: 'Launch dates', serverTitle: 'Launch dates' });
      expect(await repo.get(recording.id)).toMatchObject({
        title: 'Launch dates',
        serverTitle: 'Launch dates',
      });
    });

    it('subscribe notifies on every change until unsubscribed', async () => {
      let calls = 0;
      const unsubscribe = repo.subscribe(() => calls++);
      const { recording } = await repo.add(input());
      await repo.update(recording.id, { progress: 0.1 });
      await repo.softDelete(recording.id);

      expect(calls).toBe(3);
      unsubscribe();
      await repo.add(input({ externalId: 'other' }));
      expect(calls).toBe(3);
    });
  });
}
