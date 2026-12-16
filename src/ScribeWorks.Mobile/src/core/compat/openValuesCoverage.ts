import type { OpenValuesFile } from './openValuesTable';

type Node = Record<string, unknown>;

export interface PhoneDocument {
  paths: Record<string, Record<string, unknown>>;
  components: { schemas: Record<string, Node> };
}

const SCHEMA_PREFIX = '#/components/schemas/';
const CHILD_KEYS = ['items', 'allOf', 'oneOf', 'anyOf'] as const;

function isNode(value: unknown): value is Node {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function refName(node: Node): string | null {
  const ref = node.$ref;
  return typeof ref === 'string' && ref.startsWith(SCHEMA_PREFIX)
    ? ref.slice(SCHEMA_PREFIX.length)
    : null;
}

function children(node: Node): Node[] {
  return CHILD_KEYS.flatMap((key) => {
    const child = node[key];
    return Array.isArray(child) ? child.filter(isNode) : isNode(child) ? [child] : [];
  });
}

// Every schema a node reaches by $ref, however deep.
function reach(document: PhoneDocument, start: unknown, into: Set<string>): void {
  if (Array.isArray(start)) {
    start.forEach((item) => reach(document, item, into));
  } else if (isNode(start)) {
    for (const [key, value] of Object.entries(start)) {
      if (key === '$ref' && typeof value === 'string' && value.startsWith(SCHEMA_PREFIX)) {
        const name = value.slice(SCHEMA_PREFIX.length);
        if (!into.has(name)) {
          into.add(name);
          reach(document, document.components.schemas[name], into);
        }
      } else {
        reach(document, value, into);
      }
    }
  }
}

function usedBy(document: PhoneDocument, part: 'requestBody' | 'parameters' | 'responses') {
  const used = new Set<string>();
  for (const operations of Object.values(document.paths)) {
    for (const operation of Object.values(operations)) {
      if (isNode(operation)) reach(document, operation[part], used);
    }
  }
  return used;
}

// The same places the api check looks for an enum behind a property: on it, on an array's items or in a schema it points to.
function hasEnum(document: PhoneDocument, node: Node, seen = new Set<string>()): boolean {
  if (Array.isArray(node.enum)) return true;
  const name = refName(node);
  if (name !== null && !seen.has(name)) {
    seen.add(name);
    if (hasEnum(document, document.components.schemas[name] ?? {}, seen)) return true;
  }
  return children(node).some((child) => hasEnum(document, child, seen));
}

// The shared schemas a property reaches by $ref before it finds an enum: the ones the api check would change for it.
function reachedSchemas(document: PhoneDocument, property: Node): Set<string> {
  const reached = new Set<string>();
  const queue: Node[] = [property];
  for (let node = queue.shift(); node !== undefined; node = queue.shift()) {
    if (Array.isArray(node.enum)) continue;
    const name = refName(node);
    if (name !== null && !reached.has(name)) {
      reached.add(name);
      const target = document.components.schemas[name];
      if (target) queue.push(target);
    }
    queue.push(...children(node));
  }
  return reached;
}

function propertyOf(document: PhoneDocument, entry: string): Node | null {
  const dot = entry.indexOf('.');
  const schema = document.components.schemas[entry.slice(0, dot)];
  const property = (schema?.properties as Record<string, unknown> | undefined)?.[
    entry.slice(dot + 1)
  ];
  return isNode(property) ? property : null;
}

// What is wrong with the file, in words that say what to do. Empty when every set of values in a reply is decided.
export function coverageProblems(document: PhoneDocument, file: OpenValuesFile): string[] {
  const requests = new Set([...usedBy(document, 'requestBody'), ...usedBy(document, 'parameters')]);
  const replies = usedBy(document, 'responses');
  const open = Object.values(file.open).flat();
  const closed = Object.keys(file.closed);
  const problems: string[] = [];

  for (const [schema, definition] of Object.entries(document.components.schemas)) {
    if (!replies.has(schema) || requests.has(schema)) continue;
    for (const [property, value] of Object.entries(
      (definition.properties ?? {}) as Record<string, unknown>,
    )) {
      const entry = `${schema}.${property}`;
      if (
        isNode(value) &&
        hasEnum(document, value) &&
        !open.includes(entry) &&
        !closed.includes(entry)
      ) {
        problems.push(
          `${entry} has allowed values in a reply and is in neither list. Read it with \`known\`, add it to \`open\`, or add it to \`closed\` with a reason.`,
        );
      }
    }
  }

  for (const entry of [...open, ...closed]) {
    const property = propertyOf(document, entry);
    const schema = entry.slice(0, entry.indexOf('.'));
    if (property === null) problems.push(`${entry} is listed and is not in the document.`);
    else if (!hasEnum(document, property))
      problems.push(`${entry} is listed and has no allowed values in the document.`);
    else if (
      requests.has(schema) ||
      [...reachedSchemas(document, property)].some((r) => requests.has(r))
    )
      problems.push(`${entry} is used by a request, and the app sends its values.`);
    else if (!replies.has(schema))
      problems.push(`${entry} is listed and its schema is not used by any reply.`);
  }
  for (const entry of open.filter((e) => closed.includes(e))) {
    problems.push(`${entry} is in both lists.`);
  }
  for (const [entry, reason] of Object.entries(file.closed)) {
    if (reason.trim() === '') problems.push(`${entry} is closed without a reason.`);
  }
  return problems;
}
