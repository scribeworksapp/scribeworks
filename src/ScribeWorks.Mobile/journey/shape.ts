function kind(value: unknown): string {
  if (value === null) return 'null';
  return Array.isArray(value) ? 'array' : typeof value;
}

// The rules of upload/goldenShape.ts shapeDiff (key sets and JSON value kinds, never values; a null on either side
// matches any kind), except that a key the golden doesn't have is allowed: a newer server may add fields.
export function atLeastShape(actual: unknown, golden: unknown, path = '$'): string[] {
  if (actual === null || golden === null) return [];
  if (kind(actual) !== kind(golden)) return [`${path}: ${kind(actual)} but golden ${kind(golden)}`];
  if (Array.isArray(actual) && Array.isArray(golden)) {
    return golden.length === 0 || actual.length === 0
      ? []
      : actual.flatMap((item, i) => atLeastShape(item, golden[0], `${path}[${i}]`));
  }
  if (typeof actual === 'object' && typeof golden === 'object') {
    const a = actual as Record<string, unknown>;
    const g = golden as Record<string, unknown>;
    return Object.keys(g).flatMap((key) =>
      key in a
        ? atLeastShape(a[key], g[key], `${path}.${key}`)
        : [`${path}.${key}: missing, golden has it`],
    );
  }
  return [];
}

// Throws when the last reply doesn't have at least the golden's shape.
export function expectShape(reply: unknown, golden: unknown): void {
  const problems = atLeastShape(reply, golden);
  if (problems.length > 0) throw new Error(`Reply differs from the golden: ${problems.join('; ')}`);
}
