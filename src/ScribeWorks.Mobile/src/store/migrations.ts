import type { SqlDb } from './SqlDb';

// Each entry takes the database from version index to index + 1; PRAGMA user_version records where it is.
export const migrations: readonly string[] = [
  `CREATE TABLE recordings (
     id TEXT PRIMARY KEY,
     source_kind TEXT NOT NULL,
     source_name TEXT NOT NULL,
     external_id TEXT NOT NULL,
     title TEXT NOT NULL,
     recorded_at TEXT NOT NULL,
     duration_ms INTEGER NOT NULL,
     audio_uri TEXT,
     mime_type TEXT NOT NULL,
     stage TEXT NOT NULL,
     progress REAL NOT NULL DEFAULT 0,
     error_stage TEXT,
     error_message TEXT,
     server_id TEXT,
     audio_uploaded INTEGER NOT NULL DEFAULT 0,
     uploaded_at TEXT,
     words INTEGER,
     language TEXT,
     engine TEXT,
     created_at TEXT NOT NULL,
     deleted_at TEXT,
     UNIQUE (source_kind, external_id)
   );
   CREATE INDEX recordings_recorded_at ON recordings (recorded_at DESC);
   CREATE TABLE segments (
     recording_id TEXT NOT NULL REFERENCES recordings (id),
     seq INTEGER NOT NULL,
     start_ms INTEGER NOT NULL,
     end_ms INTEGER NOT NULL,
     text TEXT NOT NULL,
     PRIMARY KEY (recording_id, seq)
   );`,
  `ALTER TABLE recordings ADD COLUMN upload_audio_once INTEGER NOT NULL DEFAULT 0;`,
  'ALTER TABLE recordings ADD COLUMN send_to_webhooks INTEGER NOT NULL DEFAULT 1',
  // The last synced vocabulary (C-V7): one row, the server's view as JSON.
  `CREATE TABLE vocabulary (
     id INTEGER PRIMARY KEY CHECK (id = 1),
     stamp TEXT NOT NULL,
     synced_at TEXT NOT NULL,
     view_json TEXT NOT NULL
   )`,
  // Bookmark offsets in ms as a JSON array; null = none (SCR-556 C6).
  'ALTER TABLE recordings ADD COLUMN bookmarks_ms TEXT',
  // How the recording began: 'lockScreen' from the tile, control or Siri; null = in the app (SCR-558 C4).
  'ALTER TABLE recordings ADD COLUMN started_from TEXT',
  // The joined speaker number of each line; null = none found or not run (SCR-861 C4).
  'ALTER TABLE segments ADD COLUMN speaker INTEGER',
  // PhoneSpeakers as JSON; null = a row from before on-phone speakers.
  'ALTER TABLE recordings ADD COLUMN speakers TEXT',
  `CREATE TABLE speaker_turns (
     recording_id TEXT NOT NULL REFERENCES recordings (id),
     seq INTEGER NOT NULL,
     start_ms INTEGER NOT NULL,
     end_ms INTEGER NOT NULL,
     speaker INTEGER NOT NULL,
     PRIMARY KEY (recording_id, seq)
   )`,
  // Languages on a recording (K2): the spans as JSON, whether the server holds an older transcript, and each line's language.
  `ALTER TABLE recordings ADD COLUMN languages TEXT;
   ALTER TABLE recordings ADD COLUMN transcript_pending INTEGER;
   ALTER TABLE segments ADD COLUMN language TEXT;`,
  // How the transcript was made (D32, D33): the TranscriptionRun as JSON; null = a row from before.
  'ALTER TABLE recordings ADD COLUMN transcription TEXT',
  // Server transcription (SCR-1557): transcribeOn and the server's last word, each as JSON; null = the phone transcribes.
  `ALTER TABLE recordings ADD COLUMN transcribe_on TEXT;
   ALTER TABLE recordings ADD COLUMN server_run TEXT;`,
  // The title the server had when the phone last looked (SCR-1604); null = not looked yet.
  'ALTER TABLE recordings ADD COLUMN server_title TEXT',
];

// One run per database object, so the repo and the vocabulary store can share a database without racing each other.
const running = new WeakMap<SqlDb, Promise<void>>();

export function migrate(db: SqlDb): Promise<void> {
  let run = running.get(db);
  if (!run) {
    run = runMigrations(db);
    running.set(db, run);
  }
  return run;
}

async function runMigrations(db: SqlDb): Promise<void> {
  const rows = await db.all<{ user_version: number }>('PRAGMA user_version');
  const current = rows[0]?.user_version ?? 0;
  for (let version = current; version < migrations.length; version++) {
    await db.transaction(async () => {
      await db.exec(migrations[version]);
      await db.exec(`PRAGMA user_version = ${version + 1}`);
    });
  }
}
