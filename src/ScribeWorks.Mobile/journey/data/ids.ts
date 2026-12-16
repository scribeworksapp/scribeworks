import { randomBytes } from 'node:crypto';

// Several journey files run against one server, so nothing the journey makes may collide with another run.
export function randomId(prefix: string): string {
  return `${prefix}-${randomBytes(6).toString('hex')}`;
}

// A word made only of letters, for the vocabulary (a term is spelled, not numbered).
export function randomWord(): string {
  return [...randomBytes(6)].map((b) => String.fromCharCode(97 + (b % 26))).join('');
}
