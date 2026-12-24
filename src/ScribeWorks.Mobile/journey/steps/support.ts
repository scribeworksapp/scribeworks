import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import createResponse from '../../../contracts/recordings/create-response.json';
import type { CreateRecordingRequest } from '../../src/core/upload/RecordingsApi';
import { expectShape } from '../shape';
import { MissingInput } from '../skipped';
import type { JourneyContext } from '../Step';

// Fields of the recording page that the oldest supported server doesn't send yet, as dotted paths from the top of the page.
// The app reads each as optional. A number is a place in a list: shapes compare a list's items with the golden's first one.
// Delete an entry once that server sends it.
const NEWER_PAGE_FIELDS = [
  'transcription', // SCR-1557
  'summary.tags', // SCR-1605
  'speakers.matchNote', // SCR-1630, like the three below
  'speakers.rows.0.matchTip',
  'speakers.rows.0.unmatch',
  'speakers.rows.0.unmatchLabel',
] as const;

// The same for a summary card read by itself, where the page's `summary` is the top.
const NEWER_CARD_FIELDS = ['tags'] as const; // SCR-1605

// The same for the voice profile page.
const NEWER_VOICE_FIELDS = ['shared'] as const; // SCR-1630

// The golden without the listed paths the reply doesn't have. A field that is sent is still checked.
function withoutMissing(golden: unknown, reply: unknown, paths: readonly string[]): unknown {
  const copy = structuredClone(golden) as Record<string, unknown>;
  for (const path of paths) {
    const keys = path.split('.');
    const last = keys.pop() as string;
    let from: unknown = copy;
    let at: unknown = reply;
    for (const key of keys) {
      from = (from as Record<string, unknown> | undefined)?.[key];
      at = (at as Record<string, unknown> | undefined)?.[key];
    }
    const fromObject = from as Record<string, unknown> | null | undefined;
    const atObject = at as Record<string, unknown> | null | undefined;
    if (fromObject && typeof fromObject === 'object' && !(atObject && last in atObject)) {
      delete fromObject[last];
    }
  }
  return copy;
}

// expectShape for a recording page. Only against an older server may the fields above be missing; one that is sent is checked.
export function expectPageShape(context: JourneyContext, golden: unknown): void {
  const reply = context.lastReply();
  expectShape(
    reply,
    context.olderServer ? withoutMissing(golden, reply, NEWER_PAGE_FIELDS) : golden,
  );
}

// expectShape for a summary card read by itself, with the same older-server allowance.
export function expectCardShape(context: JourneyContext, golden: unknown): void {
  const reply = context.lastReply();
  expectShape(
    reply,
    context.olderServer ? withoutMissing(golden, reply, NEWER_CARD_FIELDS) : golden,
  );
}

// expectShape for the voice profile page, with the same older-server allowance.
export function expectVoicePageShape(context: JourneyContext, golden: unknown): void {
  const reply = context.lastReply();
  expectShape(
    reply,
    context.olderServer ? withoutMissing(golden, reply, NEWER_VOICE_FIELDS) : golden,
  );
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
