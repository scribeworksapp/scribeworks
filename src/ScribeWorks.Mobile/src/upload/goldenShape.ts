import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

export function golden(path: string): unknown {
  return JSON.parse(readFileSync(resolve(__dirname, '../../../contracts', path), 'utf8'));
}

function kind(value: unknown): string {
  if (value === null) return 'null';
  return Array.isArray(value) ? 'array' : typeof value;
}

// Key sets and JSON value kinds, never values; a null in either side matches any kind (a nullable field).
export function shapeDiff(actual: unknown, expected: unknown, path = '$'): string[] {
  if (actual === null || expected === null) return [];
  if (kind(actual) !== kind(expected))
    return [`${path}: ${kind(actual)} but golden ${kind(expected)}`];
  if (Array.isArray(actual) && Array.isArray(expected)) {
    return expected.length === 0 || actual.length === 0
      ? []
      : actual.flatMap((item, i) => shapeDiff(item, expected[0], `${path}[${i}]`));
  }
  if (typeof actual === 'object' && typeof expected === 'object') {
    const a = actual as Record<string, unknown>;
    const e = expected as Record<string, unknown>;
    const keys = [...new Set([...Object.keys(a), ...Object.keys(e)])];
    return keys.flatMap((key) =>
      !(key in a)
        ? [`${path}.${key}: missing, golden has it`]
        : !(key in e)
          ? [`${path}.${key}: not in golden`]
          : shapeDiff(a[key], e[key], `${path}.${key}`),
    );
  }
  return [];
}
