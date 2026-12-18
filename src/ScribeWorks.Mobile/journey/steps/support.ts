import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import createResponse from '../../../contracts/recordings/create-response.json';
import type { CreateRecordingRequest } from '../../src/core/upload/RecordingsApi';
import { expectShape } from '../shape';
import { MissingInput } from '../skipped';
import type { JourneyContext } from '../Step';

// Fields of the recording page that the oldest supported server doesn't send yet. The app reads each as optional. Delete an
// entry once that server sends it.
const NEWER_PAGE_FIELDS = ['transcription'] as const; // SCR-1557

// expectShape for a recording page. Only against an older server may the fields above be missing; one that is sent is checked.
export function expectPageShape(context: JourneyContext, golden: Record<string, unknown>): void {
  const reply = context.lastReply();
  const expected = { ...golden };
  if (context.olderServer && typeof reply === 'object' && reply !== null) {
    for (const field of NEWER_PAGE_FIELDS) if (!(field in reply)) delete expected[field];
  }
  expectShape(reply, expected);
}

// What an earlier step left, or a skipped step when it left nothing.
export function need(context: JourneyContext, key: string, what: string): string {
  const value = context.ids.get(key);
  if (value === undefined) throw new MissingInput(what);
  return value;
}

// Throws naming the field when a value the server sent back is not the one this build expects.
export function expectSame(field: string, actual: unknown, expected: unknown): void {
  if (JSON.stringify(actual) !== JSON.stringify(expected)) {
    throw new Error(
      `${field} came back ${JSON.stringify(actual)}, expected ${JSON.stringify(expected)}`,
    );
  }
}

// A step that expects the server to refuse: the one status it expects, nothing else.
export async function expectRefused(
  what: string,
  status: number,
  call: () => Promise<unknown>,
): Promise<void> {
  try {
    await call();
  } catch (error) {
    const actual = (error as { status?: number }).status;
    if (actual === status) return;
    throw new Error(`${what} was refused with ${actual ?? 'no status'}, expected ${status}`, {
      cause: error,
    });
  }
  throw new Error(`${what} was accepted, expected a refusal with ${status}`);
}

// Writes bytes to a folder of this run's own and removes it when the journey ends.
export async function writeTemp(context: JourneyContext, bytes: Uint8Array): Promise<string> {
  const folder = await mkdtemp(join(tmpdir(), 'journey-'));
  context.atEnd(() => rm(folder, { recursive: true, force: true }));
  const file = join(folder, 'audio.wav');
  await writeFile(file, bytes);
  return file;
}

// Uploads one recording the way the app does and remembers its id under `key`.
export async function createAs(
  context: JourneyContext,
  key: string,
  request: CreateRecordingRequest,
): Promise<string> {
  const created = await context.clients.recordings.createRecording(request);
  expectShape(context.lastReply(), createResponse);
  expectSame(`${key}: created`, created.created, true);
  context.ids.set(key, created.id);
  return created.id;
}
