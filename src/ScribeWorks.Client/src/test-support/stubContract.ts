// Serves golden contract files (src/contracts/**) as the network, by replacing fetch.
// Works in Vitest and in Playwright CT (it needs no test runner API). Files load lazily,
// so a missing golden file fails only the test that asks for it.
// A file named `__fixtures__/<name>` is read from this folder's own fixtures, for testing the stub.
const contracts = import.meta.glob('../../../contracts/**/*.json', { import: 'default' });
const fixtures = import.meta.glob('./__fixtures__/**/*.json', { import: 'default' });

export type StubRoute = string | { status: number; file?: string };

async function load(file: string): Promise<unknown> {
  const loader = file.startsWith('__fixtures__/')
    ? fixtures[`./${file}`]
    : contracts[`../../../contracts/${file}`];
  if (!loader) throw new Error(`stubContract: no golden file "${file}" under src/contracts`);
  return loader();
}

function json(status: number, body?: unknown): Response {
  return new Response(body === undefined ? null : JSON.stringify(body), {
    status,
    headers: body === undefined ? {} : { 'Content-Type': 'application/json' },
  });
}

// routes: `METHOD /path` (with or without the query) -> golden file, or { status, file? }.
// Returns a function that puts the real fetch back.
export function stubContract(routes: Record<string, StubRoute>): () => void {
  const realFetch = globalThis.fetch;
  globalThis.fetch = async (input, init) => {
    const method = (init?.method ?? 'GET').toUpperCase();
    const url = new URL(
      typeof input === 'string' ? input : input instanceof URL ? input.href : input.url,
      'http://stub.local',
    );
    const route =
      routes[`${method} ${url.pathname}${url.search}`] ?? routes[`${method} ${url.pathname}`];
    if (route === undefined)
      throw new Error(`stubContract: no route for ${method} ${url.pathname}${url.search}`);
    const { status, file } = typeof route === 'string' ? { status: 200, file: route } : route;
    return json(status, file === undefined ? undefined : await load(file));
  };
  return () => {
    globalThis.fetch = realFetch;
  };
}
