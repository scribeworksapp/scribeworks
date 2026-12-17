import { golden } from '../src/upload/goldenShape';

// Answers the two calls the shipped steps make, like a server would: the exchange with its golden reply, and /api/me.
export function fakeServer(overrides: Record<string, () => Response> = {}): typeof fetch {
  const routes: Record<string, () => Response> = {
    'POST /api/app/auth/device-sessions/exchange': () =>
      Response.json(golden('device-sign-in/exchange-response.json'), { status: 201 }),
    'GET /api/app/me': () => Response.json(golden('identity/me.json')),
    ...overrides,
  };
  return async (input, init) => {
    const url = new URL(String(input));
    const make = routes[`${init?.method ?? 'GET'} ${url.pathname}`];
    return make ? make() : new Response(null, { status: 404 });
  };
}

export const settings = {
  SCRIBEWORKS_JOURNEY_SERVER: 'https://scribe.example',
  SCRIBEWORKS_JOURNEY_CODE: 'c0de',
  SCRIBEWORKS_JOURNEY_VERIFIER: 'v3rifier',
};
