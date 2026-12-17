// A string from the server that the app reads from a closed set. The server may add a value later; an installed app
// then sees 'unknown' instead of a string it has no words or icon for, and the compiler makes every Record and switch
// handle it.
export type OrUnknown<T extends string> = T | 'unknown';

export function known<T extends string>(values: readonly T[], value: string): OrUnknown<T> {
  return (values as readonly string[]).includes(value) ? (value as T) : 'unknown';
}
