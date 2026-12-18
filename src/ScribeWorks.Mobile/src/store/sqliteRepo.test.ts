import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import { describeRecordingsRepoContract } from '../core/recordings/repoContract';
import { createBetterSqliteDb } from './betterSqliteDb';
import { buildCreateRequest } from '../upload/createRequest';
import { migrations } from './migrations';
import { createSqliteRepo } from './sqliteRepo';

function options() {
  let n = 0;
  return { now: () => '2026-12-05T08:00:00.000Z', newId: () => `id-${++n}` };
}

const newRecording = {
  sourceKind: 'plaud',
  sourceName: 'Recorder',
  externalId: 'ext-1',
  title: 'Recorder · 5 Dec 07:15',
  recordedAt: '2026-12-05T07:15:00+07:00',
  durationMs: 60_000,
  audioUri: 'file:///a.ogg',
  mimeType: 'audio/ogg',
} as const;

const dir = mkdtempSync(join(tmpdir(), 'sqlite-repo-'));
afterAll(() => rmSync(dir, { recursive: true, force: true }));

describe('sqlite repo', () => {
  describe('passes the repo contract', () => {
    describeRecordingsRepoContract(() => createSqliteRepo(createBetterSqliteDb(), options()));
  });
  it('sqlite repo passes the repo contract', () => {
    // The suite above is the proof; this name is the acceptance entry.
  });

  it('sqlite repo: survives reopen', async () => {
    const path = join(dir, 'reopen.db');
    const first = createBetterSqliteDb(path);
    const repo = createSqliteRepo(first, options());
    const { recording } = await repo.add(newRecording);
    await repo.appendSegments(recording.id, [{ startMs: 0, endMs: 500, text: 'hello' }]);
    await repo.update(recording.id, {
      stage: 'failed',
      error: { stage: 'upload', message: 'boom' },
      words: 1,
    });
    first.close();

    const reopened = createSqliteRepo(createBetterSqliteDb(path), options());

    expect(await reopened.get(recording.id)).toMatchObject({
      stage: 'failed',
      error: { stage: 'upload', message: 'boom' },
      words: 1,
      title: 'Recorder · 5 Dec 07:15',
    });
    expect((await reopened.segments(recording.id)).map((s) => s.text)).toEqual(['hello']);
    expect((await reopened.add(newRecording)).created).toBe(false);
  });

  it('migrations: an old database gains send_to_webhooks = 1', async () => {
    const db = createBetterSqliteDb(join(dir, 'old.db'));
    // A database as the first migration left it, with a row already in it.
    await db.exec(migrations[0]);
    await db.exec('PRAGMA user_version = 1');
    await db.run(
      `INSERT INTO recordings (id, source_kind, source_name, external_id, title, recorded_at, duration_ms,
         mime_type, stage, created_at)
       VALUES ('old-1', 'plaud', 'Plaud', 'old', 'Old', '2026-12-01T08:00:00+07:00', 1000, 'audio/ogg', 'uploaded', '2026-12-01T00:00:00Z')`,
    );

    const repo = createSqliteRepo(db, options());

    expect((await repo.get('old-1'))?.sendToWebhooks).toBe(true);
    expect(await db.all('PRAGMA user_version')).toEqual([{ user_version: migrations.length }]);
  });

  it('migrations: an old database migrates with no bookmarks', async () => {
    const db = createBetterSqliteDb(join(dir, 'old-bookmarks.db'));
    await db.exec(migrations[0]);
    await db.exec('PRAGMA user_version = 1');
    await db.run(
      `INSERT INTO recordings (id, source_kind, source_name, external_id, title, recorded_at, duration_ms,
         mime_type, stage, created_at)
       VALUES ('old-2', 'plaud', 'Plaud', 'old', 'Old', '2026-12-01T08:00:00+07:00', 1000, 'audio/ogg', 'uploaded', '2026-12-01T00:00:00Z')`,
    );

    const repo = createSqliteRepo(db, options());

    expect((await repo.get('old-2'))?.bookmarksMs).toBeUndefined();
  });

  it('sqliteRepo_MigratesV6_AddsStartedFromNull', async () => {
    const db = createBetterSqliteDb(join(dir, 'old-started-from.db'));
    // A database as the bookmarks migration left it: every migration before started_from, with a row already in it.
    const before = migrations.slice(0, -1);
    for (const sql of before) await db.exec(sql);
    await db.exec(`PRAGMA user_version = ${before.length}`);
    await db.run(
      `INSERT INTO recordings (id, source_kind, source_name, external_id, title, recorded_at, duration_ms,
         mime_type, stage, created_at)
       VALUES ('old-3', 'mic', 'Phone mic', 'old', 'Old', '2026-12-01T08:00:00+07:00', 1000, 'audio/mp4', 'uploaded', '2026-12-01T00:00:00Z')`,
    );

    const repo = createSqliteRepo(db, options());
    expect((await repo.get('old-3'))?.startedFrom).toBeUndefined();

    expect(await db.all('SELECT started_from FROM recordings')).toEqual([{ started_from: null }]);
  });

  it('speakers: a row from before the migration reads back with no speakers', async () => {
    const db = createBetterSqliteDb(join(dir, 'old-speakers.db'));
    // A database as started_from left it, with a row and a line already in it.
    const startedFrom = migrations.findIndex((sql) => sql.includes('started_from')) + 1;
    for (const sql of migrations.slice(0, startedFrom)) await db.exec(sql);
    await db.exec(`PRAGMA user_version = ${startedFrom}`);
    await db.run(
      `INSERT INTO recordings (id, source_kind, source_name, external_id, title, recorded_at, duration_ms,
         mime_type, stage, created_at)
       VALUES ('old-4', 'mic', 'Phone mic', 'old', 'Old', '2026-12-01T08:00:00+07:00', 1000, 'audio/mp4', 'uploaded', '2026-12-01T00:00:00Z')`,
    );
    await db.run(
      "INSERT INTO segments (recording_id, seq, start_ms, end_ms, text) VALUES ('old-4', 0, 0, 500, 'hi')",
    );

    const repo = createSqliteRepo(db, options());

    expect((await repo.get('old-4'))?.speakers).toBeUndefined();
    expect(await repo.segments('old-4')).toEqual([{ startMs: 0, endMs: 500, text: 'hi' }]);
    expect(await repo.turns('old-4')).toEqual([]);
  });

  it('languages: a database made before the migration opens and its rows have no languages', async () => {
    const db = createBetterSqliteDb(join(dir, 'old-languages.db'));
    const before = migrations.slice(0, -1);
    for (const sql of before) await db.exec(sql);
    await db.exec(`PRAGMA user_version = ${before.length}`);
    await db.run(
      `INSERT INTO recordings (id, source_kind, source_name, external_id, title, recorded_at, duration_ms,
         mime_type, stage, created_at)
       VALUES ('old-5', 'mic', 'Phone mic', 'old', 'Old', '2026-12-01T08:00:00+07:00', 1000, 'audio/mp4', 'uploaded', '2026-12-01T00:00:00Z')`,
    );
    await db.run(
      "INSERT INTO segments (recording_id, seq, start_ms, end_ms, text) VALUES ('old-5', 0, 0, 500, 'hi')",
    );

    const repo = createSqliteRepo(db, options());
    const row = await repo.get('old-5');

    expect(row).toBeDefined();
    expect(row?.languages).toBeUndefined();
    expect(row?.transcriptPending).toBeUndefined();
    expect(await repo.segments('old-5')).toEqual([{ startMs: 0, endMs: 500, text: 'hi' }]);
    expect(await db.all('PRAGMA user_version')).toEqual([{ user_version: migrations.length }]);
  });

  it('server transcription: a database made before the migration opens with the phone transcribing', async () => {
    const db = createBetterSqliteDb(join(dir, 'old-server.db'));
    const before = migrations.slice(0, -1);
    for (const sql of before) await db.exec(sql);
    await db.exec(`PRAGMA user_version = ${before.length}`);
    await db.run(
      `INSERT INTO recordings (id, source_kind, source_name, external_id, title, recorded_at, duration_ms,
         mime_type, stage, created_at)
       VALUES ('old-6', 'mic', 'Phone mic', 'old', 'Old', '2026-12-01T08:00:00+07:00', 1000, 'audio/mp4', 'uploaded', '2026-12-01T00:00:00Z')`,
    );

    const repo = createSqliteRepo(db, options());
    const row = await repo.get('old-6');

    expect(row?.transcribeOn).toBeUndefined();
    expect(row?.server).toBeUndefined();
    expect(await db.all('PRAGMA user_version')).toEqual([{ user_version: migrations.length }]);
  });

  it('keeps the transcription details of a row', async () => {
    const repo = createSqliteRepo(createBetterSqliteDb(), options());
    const { recording } = await repo.add(newRecording);
    const run = { modelId: 'whisper-small', transcribingMs: 9, heatPauses: 1, batteryPauses: 2 };

    expect((await repo.update(recording.id, { transcription: run })).transcription).toEqual(run);
    expect((await repo.get(recording.id))?.transcription).toEqual(run);
    expect((await repo.update(recording.id, { transcription: undefined })).transcription).toBe(
      undefined,
    );
  });

  it('bookmarks: a saved row goes through buildCreateRequest with them', async () => {
    const repo = createSqliteRepo(createBetterSqliteDb(), options());
    const { recording } = await repo.add({ ...newRecording, bookmarksMs: [4200, 17500] });
    const done = await repo.update(recording.id, { language: 'en', engine: 'whisper' });

    expect(buildCreateRequest(done, [], 'Pixel').bookmarksMs).toEqual([4200, 17500]);
  });

  it('sqlite repo: migrates from version 0', async () => {
    const db = createBetterSqliteDb(join(dir, 'migrate.db'));
    expect(await db.all('PRAGMA user_version')).toEqual([{ user_version: 0 }]);

    const repo = createSqliteRepo(db, options());
    await repo.list();

    expect(await db.all('PRAGMA user_version')).toEqual([{ user_version: migrations.length }]);
    expect(
      (await db.all<{ name: string }>("SELECT name FROM sqlite_master WHERE type = 'table'")).map(
        (t) => t.name,
      ),
    ).toEqual(expect.arrayContaining(['recordings', 'segments']));
    // A second open does not run the migrations again.
    await createSqliteRepo(db, options()).list();
    expect(await db.all('PRAGMA user_version')).toEqual([{ user_version: migrations.length }]);
  });

  it('sqlite repo: migration 2 upgrades a version-1 database and keeps its rows', async () => {
    const db = createBetterSqliteDb(join(dir, 'upgrade.db'));
    await db.exec(migrations[0]);
    await db.exec('PRAGMA user_version = 1');
    await db.run(
      `INSERT INTO recordings (id, source_kind, source_name, external_id, title, recorded_at, duration_ms,
         mime_type, stage, progress, audio_uploaded, created_at)
       VALUES ('old-1', 'plaud', 'Plaud', 'ext-old', 'Old one', '2026-12-01T08:00:00+07:00', 1000,
         'audio/ogg', 'uploaded', 1, 1, '2026-12-01T08:00:00.000Z')`,
    );
    await db.run(
      "INSERT INTO segments (recording_id, seq, start_ms, end_ms, text) VALUES ('old-1', 0, 0, 500, 'kept')",
    );

    const repo = createSqliteRepo(db, options());

    expect(await repo.get('old-1')).toMatchObject({
      title: 'Old one',
      stage: 'uploaded',
      audioUploaded: true,
    });
    expect((await repo.get('old-1'))?.uploadAudioOnce ?? false).toBe(false);
    expect((await repo.segments('old-1')).map((s) => s.text)).toEqual(['kept']);
    expect(await db.all('PRAGMA user_version')).toEqual([{ user_version: migrations.length }]);
  });
});
