import type {
  NewRecording,
  RecordingPatch,
  RecordingsRepo,
} from '../core/recordings/RecordingsRepo';
import type {
  LocalRecording,
  PhoneSpeakers,
  PipelineStage,
  Segment,
  ServerRun,
  SpeakerTurn,
  TranscribeOn,
  TranscriptionRun,
} from '../core/recordings/types';
import type { LanguageSpan } from '../core/languages/spans';
import type { SourceKind } from '../core/sources/types';
import { migrate } from './migrations';
import type { SqlDb, SqlValue } from './SqlDb';

export interface SqliteRepoOptions {
  now: () => string;
  newId: () => string;
}

interface Row {
  id: string;
  source_kind: SourceKind;
  source_name: string;
  external_id: string;
  title: string;
  recorded_at: string;
  duration_ms: number;
  audio_uri: string | null;
  mime_type: string;
  stage: PipelineStage;
  progress: number;
  error_stage: string | null;
  error_message: string | null;
  server_id: string | null;
  audio_uploaded: number;
  upload_audio_once: number;
  uploaded_at: string | null;
  words: number | null;
  language: string | null;
  engine: string | null;
  created_at: string;
  send_to_webhooks: number;
  deleted_at: string | null;
  bookmarks_ms: string | null;
  started_from: string | null;
  speakers: string | null;
  languages: string | null;
  transcript_pending: number | null;
  transcription: string | null;
  transcribe_on: string | null;
  server_run: string | null;
  server_title: string | null;
}

function toRecording(row: Row): LocalRecording {
  const rec: LocalRecording = {
    id: row.id,
    sourceKind: row.source_kind,
    sourceName: row.source_name,
    externalId: row.external_id,
    title: row.title,
    recordedAt: row.recorded_at,
    durationMs: row.duration_ms,
    audioUri: row.audio_uri,
    mimeType: row.mime_type,
    stage: row.stage,
    progress: row.progress,
    audioUploaded: row.audio_uploaded === 1,
    sendToWebhooks: row.send_to_webhooks === 1,
    createdAt: row.created_at,
  };
  if (row.error_stage !== null && row.error_message !== null)
    rec.error = { stage: row.error_stage, message: row.error_message };
  if (row.upload_audio_once === 1) rec.uploadAudioOnce = true;
  if (row.server_id !== null) rec.serverId = row.server_id;
  if (row.uploaded_at !== null) rec.uploadedAt = row.uploaded_at;
  if (row.words !== null) rec.words = row.words;
  if (row.language !== null) rec.language = row.language;
  if (row.engine !== null) rec.engine = row.engine;
  if (row.deleted_at !== null) rec.deletedAt = row.deleted_at;
  if (row.bookmarks_ms !== null) rec.bookmarksMs = JSON.parse(row.bookmarks_ms) as number[];
  if (row.started_from === 'lockScreen') rec.startedFrom = 'lockScreen';
  if (row.speakers !== null) rec.speakers = JSON.parse(row.speakers) as PhoneSpeakers;
  if (row.languages !== null) rec.languages = JSON.parse(row.languages) as LanguageSpan[];
  if (row.transcript_pending !== null) rec.transcriptPending = row.transcript_pending === 1;
  if (row.transcription !== null)
    rec.transcription = JSON.parse(row.transcription) as TranscriptionRun;
  if (row.transcribe_on !== null) rec.transcribeOn = JSON.parse(row.transcribe_on) as TranscribeOn;
  if (row.server_run !== null) rec.server = JSON.parse(row.server_run) as ServerRun;
  if (row.server_title !== null) rec.serverTitle = row.server_title;
  return rec;
}

// A patch key maps to its columns; an undefined value clears them, as spreading a patch over a row does.
const patchColumns: Record<keyof RecordingPatch, (v: never) => Record<string, SqlValue>> = {
  sourceName: (v: string) => ({ source_name: v }),
  title: (v: string) => ({ title: v }),
  serverTitle: (v: string | undefined) => ({ server_title: v ?? null }),
  recordedAt: (v: string) => ({ recorded_at: v }),
  durationMs: (v: number) => ({ duration_ms: v }),
  audioUri: (v: string | null) => ({ audio_uri: v ?? null }),
  mimeType: (v: string) => ({ mime_type: v }),
  stage: (v: string) => ({ stage: v }),
  progress: (v: number) => ({ progress: v }),
  error: (v: { stage: string; message: string } | undefined) => ({
    error_stage: v?.stage ?? null,
    error_message: v?.message ?? null,
  }),
  serverId: (v: string | undefined) => ({ server_id: v ?? null }),
  audioUploaded: (v: boolean) => ({ audio_uploaded: v ? 1 : 0 }),
  uploadAudioOnce: (v: boolean | undefined) => ({ upload_audio_once: v ? 1 : 0 }),
  uploadedAt: (v: string | undefined) => ({ uploaded_at: v ?? null }),
  words: (v: number | undefined) => ({ words: v ?? null }),
  language: (v: string | undefined) => ({ language: v ?? null }),
  engine: (v: string | undefined) => ({ engine: v ?? null }),
  sendToWebhooks: (v: boolean) => ({ send_to_webhooks: v ? 1 : 0 }),
  deletedAt: (v: string | undefined) => ({ deleted_at: v ?? null }),
  speakers: (v: PhoneSpeakers | undefined) => ({ speakers: v ? JSON.stringify(v) : null }),
  languages: (v: LanguageSpan[] | undefined) => ({ languages: v ? JSON.stringify(v) : null }),
  transcriptPending: (v: boolean | undefined) => ({
    transcript_pending: v === undefined ? null : v ? 1 : 0,
  }),
  transcription: (v: TranscriptionRun | undefined) => ({
    transcription: v ? JSON.stringify(v) : null,
  }),
  transcribeOn: (v: TranscribeOn | undefined) => ({
    transcribe_on: v ? JSON.stringify(v) : null,
  }),
  server: (v: ServerRun | undefined) => ({ server_run: v ? JSON.stringify(v) : null }),
};

const initialSpeakers: PhoneSpeakers = {
  state: 'pending',
  tries: 0,
  engine: null,
  expected: null,
  count: 0,
  names: {},
  where: null,
};

export function createSqliteRepo(db: SqlDb, options: SqliteRepoOptions): RecordingsRepo {
  const listeners = new Set<() => void>();
  const notify = () => listeners.forEach((l) => l());

  // Every operation runs one at a time, so a transaction never interleaves with another call.
  let tail: Promise<unknown> = Promise.resolve();
  const ready = migrate(db);
  function serial<T>(fn: () => Promise<T>): Promise<T> {
    const result = tail.then(() => ready).then(fn);
    tail = result.catch(() => undefined);
    return result;
  }

  async function find(id: string): Promise<Row | undefined> {
    return (await db.all<Row>('SELECT * FROM recordings WHERE id = ?', [id]))[0];
  }

  async function must(id: string): Promise<Row> {
    const row = await find(id);
    if (!row) throw new Error(`No recording ${id}`);
    return row;
  }

  async function save(id: string, patch: RecordingPatch): Promise<LocalRecording> {
    const row = await must(id);
    const columns: Record<string, SqlValue> = {};
    for (const [key, value] of Object.entries(patch)) {
      const map = patchColumns[key as keyof RecordingPatch];
      if (!map) throw new Error(`Cannot patch ${key}`);
      Object.assign(columns, map(value as never));
    }
    const names = Object.keys(columns);
    if (names.length === 0) return toRecording(row);
    await db.run(`UPDATE recordings SET ${names.map((n) => `${n} = ?`).join(', ')} WHERE id = ?`, [
      ...names.map((n) => columns[n]),
      id,
    ]);
    const next = toRecording(await must(id));
    notify();
    return next;
  }

  return {
    hasExternalId: (sourceKind, externalId) =>
      serial(
        async () =>
          (
            await db.all<Row>(
              'SELECT id FROM recordings WHERE source_kind = ? AND external_id = ? LIMIT 1',
              [sourceKind, externalId],
            )
          ).length > 0,
      ),
    add: (input: NewRecording) =>
      serial(async () => {
        const existing = (
          await db.all<Row>('SELECT * FROM recordings WHERE source_kind = ? AND external_id = ?', [
            input.sourceKind,
            input.externalId,
          ])
        )[0];
        if (existing) return { recording: toRecording(existing), created: false };
        const id = options.newId();
        await db.run(
          `INSERT INTO recordings (id, source_kind, source_name, external_id, title, recorded_at, duration_ms,
             audio_uri, mime_type, stage, progress, audio_uploaded, created_at, bookmarks_ms, started_from, speakers, languages, transcribe_on)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, 0, ?, ?, ?, ?, ?, ?)`,
          [
            id,
            input.sourceKind,
            input.sourceName,
            input.externalId,
            input.title,
            input.recordedAt,
            input.durationMs,
            input.audioUri,
            input.mimeType,
            input.stage ?? 'queued',
            options.now(),
            input.bookmarksMs?.length ? JSON.stringify(input.bookmarksMs) : null,
            input.startedFrom ?? null,
            JSON.stringify(initialSpeakers),
            input.languages ? JSON.stringify(input.languages) : null,
            input.transcribeOn ? JSON.stringify(input.transcribeOn) : null,
          ],
        );
        const recording = toRecording(await must(id));
        notify();
        return { recording, created: true };
      }),
    list: (filter) =>
      serial(async () => {
        const rows = await db.all<Row>(
          `SELECT * FROM recordings WHERE deleted_at IS NULL${filter?.sourceKind ? ' AND source_kind = ?' : ''}
           ORDER BY recorded_at DESC, rowid ASC`,
          filter?.sourceKind ? [filter.sourceKind] : [],
        );
        return rows.map(toRecording);
      }),
    get: (id) =>
      serial(async () => {
        const row = await find(id);
        return row ? toRecording(row) : undefined;
      }),
    segments: (id) =>
      serial(async () =>
        (
          await db.all<{
            start_ms: number;
            end_ms: number;
            text: string;
            speaker: number | null;
            language: string | null;
          }>(
            'SELECT start_ms, end_ms, text, speaker, language FROM segments WHERE recording_id = ? ORDER BY seq',
            [id],
          )
        ).map((s): Segment => ({
          startMs: s.start_ms,
          endMs: s.end_ms,
          text: s.text,
          ...(s.speaker !== null && { speaker: s.speaker }),
          ...(s.language !== null && { language: s.language }),
        })),
      ),
    appendSegments: (id, segments) =>
      serial(async () => {
        await must(id);
        await db.transaction(async () => {
          const last = await db.all<{ last: number | null }>(
            'SELECT MAX(seq) AS last FROM segments WHERE recording_id = ?',
            [id],
          );
          let seq = (last[0]?.last ?? -1) + 1;
          for (const s of segments)
            await db.run(
              'INSERT INTO segments (recording_id, seq, start_ms, end_ms, text, speaker, language) VALUES (?, ?, ?, ?, ?, ?, ?)',
              [id, seq++, s.startMs, s.endMs, s.text, s.speaker ?? null, s.language ?? null],
            );
        });
        notify();
      }),
    clearSegments: (id) =>
      serial(async () => {
        await must(id);
        await db.run('DELETE FROM segments WHERE recording_id = ?', [id]);
        notify();
      }),
    turns: (id) =>
      serial(async () =>
        (
          await db.all<{ start_ms: number; end_ms: number; speaker: number }>(
            'SELECT start_ms, end_ms, speaker FROM speaker_turns WHERE recording_id = ? ORDER BY seq',
            [id],
          )
        ).map((t): SpeakerTurn => ({ startMs: t.start_ms, endMs: t.end_ms, speaker: t.speaker })),
      ),
    saveTurns: (id, turns) =>
      serial(async () => {
        await must(id);
        await db.transaction(async () => {
          await db.run('DELETE FROM speaker_turns WHERE recording_id = ?', [id]);
          let seq = 0;
          for (const t of turns)
            await db.run(
              'INSERT INTO speaker_turns (recording_id, seq, start_ms, end_ms, speaker) VALUES (?, ?, ?, ?, ?)',
              [id, seq++, t.startMs, t.endMs, t.speaker],
            );
        });
        notify();
      }),
    updateSegmentSpeakers: (id, speakers) =>
      serial(async () => {
        await must(id);
        const count = (
          await db.all<{ n: number }>('SELECT COUNT(*) AS n FROM segments WHERE recording_id = ?', [
            id,
          ])
        )[0].n;
        if (speakers.length !== count)
          throw new Error(`Expected ${count} speakers, got ${speakers.length}`);
        await db.transaction(async () => {
          let seq = 0;
          for (const speaker of speakers)
            await db.run('UPDATE segments SET speaker = ? WHERE recording_id = ? AND seq = ?', [
              speaker,
              id,
              seq++,
            ]);
        });
        notify();
      }),
    update: (id, patch) => serial(() => save(id, patch)),
    rename: (id, title) =>
      serial(async () => {
        const trimmed = title.trim();
        if (trimmed.length < 1 || trimmed.length > 200)
          throw new Error('A title is 1 to 200 characters');
        return save(id, { title: trimmed });
      }),
    softDelete: (id) =>
      serial(async () => {
        await save(id, { deletedAt: options.now() });
      }),
    subscribe(listener) {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },
  };
}
