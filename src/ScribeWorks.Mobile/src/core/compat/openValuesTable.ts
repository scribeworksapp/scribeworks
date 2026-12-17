// One row per field listed in src/contracts/app-open-values.json: the client call that reads it, the golden reply that
// carries it, and where in that reply the field sits.
export interface OpenValueRow {
  // The schema and property names, as the file lists them.
  field: string;
  // Under src/contracts.
  golden: string;
  // Where the field is in the golden reply; a number steps into a list.
  path: readonly (string | number)[];
  // Runs the client call with this reply and returns what the client hands back.
  read(reply: unknown): Promise<unknown>;
}

export interface OpenValuesFile {
  open: Record<string, string[]>;
  closed: Record<string, string>;
}

export function valueAt(root: unknown, path: readonly (string | number)[]): unknown {
  return path.reduce<unknown>(
    (node, step) => (node as Record<string | number, unknown>)[step],
    root,
  );
}

export function withValueAt(root: unknown, path: readonly (string | number)[], value: string) {
  const copy = structuredClone(root);
  const parent = valueAt(copy, path.slice(0, -1)) as Record<string | number, unknown>;
  parent[path[path.length - 1]] = value;
  return copy;
}

// Both directions: a listed field needs a row, and a row needs a listed field.
export function tableProblems(listed: readonly string[], rows: readonly OpenValueRow[]): string[] {
  const fields = rows.map((row) => row.field);
  return [
    ...listed.filter((f) => !fields.includes(f)).map((f) => `${f} is listed and has no row`),
    ...fields.filter((f) => !listed.includes(f)).map((f) => `${f} has a row and is not listed`),
  ];
}
