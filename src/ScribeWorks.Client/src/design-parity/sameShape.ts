// Compares two JSON values by key set and JSON value kind, never by value. A null on either side is
// compatible with any kind (a nullable field), and an array element must match some element of the golden.
function kind(v: unknown): string {
  if (v === null) return 'null';
  return Array.isArray(v) ? 'array' : typeof v;
}

export function shapeDiffs(golden: unknown, actual: unknown, path = '$'): string[] {
  const g = kind(golden);
  const a = kind(actual);
  if (g === 'null' || a === 'null') return [];
  if (g !== a) return [`${path}: expected ${g}, got ${a}`];
  if (g === 'array') {
    const goldenItems = golden as unknown[];
    if (goldenItems.length === 0) return [];
    return (actual as unknown[]).flatMap((item, i) => {
      const options = goldenItems.map((x) => shapeDiffs(x, item, `${path}[${i}]`));
      return options.some((d) => d.length === 0) ? [] : options[0];
    });
  }
  if (g !== 'object') return [];
  const go = golden as Record<string, unknown>;
  const ao = actual as Record<string, unknown>;
  const diffs: string[] = [];
  for (const key of Object.keys(go)) if (!(key in ao)) diffs.push(`${path}.${key}: missing`);
  for (const key of Object.keys(ao)) {
    if (!(key in go)) diffs.push(`${path}.${key}: not in the golden`);
    else diffs.push(...shapeDiffs(go[key], ao[key], `${path}.${key}`));
  }
  return diffs;
}
