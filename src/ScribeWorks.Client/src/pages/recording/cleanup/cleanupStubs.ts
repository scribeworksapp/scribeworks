import { stubContract, type StubRoute } from '../../../test-support/stubContract';

declare global {
  interface Window {
    // Each request a story made, as "METHOD path body", for its spec to read.
    calls?: string[];
  }
}

// Answers the vocabulary routes with the golden files (overrides replace a route) and logs each request with its body.
export function stubVocabulary(overrides: Record<string, StubRoute> = {}): void {
  stubContract({
    'GET /api/vocabulary/affected': 'vocabulary/affected.json',
    'POST /api/vocabulary': { status: 201, file: 'vocabulary/add-result.json' },
    ...overrides,
  });
  const stubbed = globalThis.fetch;
  window.calls = [];
  globalThis.fetch = (input, init) => {
    const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
    const { pathname, search } = new URL(url, 'http://stub.local');
    window.calls?.push(
      `${(init?.method ?? 'GET').toUpperCase()} ${pathname}${search} ${init?.body ?? ''}`.trim(),
    );
    return stubbed(input, init);
  };
}
