import { MissingInput } from '../skipped';
import type { JourneyContext } from '../Step';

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
    throw new Error(`${what} was refused with ${actual ?? 'no status'}, expected ${status}`);
  }
  throw new Error(`${what} was accepted, expected a refusal with ${status}`);
}
