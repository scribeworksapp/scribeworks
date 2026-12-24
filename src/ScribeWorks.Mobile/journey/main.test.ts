import { describe, expect, it } from 'vitest';
import { golden, shapeDiff } from '../src/upload/goldenShape';
import { fakeServer, settings } from './fakeServer';
import { runJourney, type JourneyOptions } from './main';
import type { Step } from './Step';
import { steps } from './steps';

function options(overrides: Partial<JourneyOptions> = {}): JourneyOptions {
  return {
    env: settings,
    app: '0.0.52',
    steps: steps.slice(0, 2), // the fake server only answers sign in and me
    fetch: fakeServer(),
    log: () => undefined,
    ...overrides,
  };
}

const ok = (name: string, extra: Partial<Step> = {}): Step => ({
  name,
  run: async () => undefined,
  ...extra,
});
const failing = (name: string, extra: Partial<Step> = {}): Step => ({
  name,
  run: async () => {
    throw new Error(`${name} failed`);
  },
  ...extra,
});

describe('the journey', () => {
  it('the report matches journey-report.json', async () => {
    const { exitCode, report } = await runJourney(options());
    expect(exitCode).toBe(0);
    expect(shapeDiff(report, golden('app-compat/journey-report.json'))).toEqual([]);
    expect(report?.steps.map((s) => [s.name, s.ok])).toEqual([
      ['sign in', true],
      ['me', true],
    ]);
    expect(report?.steps[1]?.calls).toEqual([{ method: 'GET', path: '/api/me', status: 200 }]);
  });

  it('a failing step gives exit 1 and later steps still run', async () => {
    const ran: string[] = [];
    const later: Step = {
      name: 'later',
      run: async () => void ran.push('later'),
    };
    const { exitCode, report } = await runJourney(options({ steps: [failing('first'), later] }));
    expect(exitCode).toBe(1);
    expect(ran).toEqual(['later']);
    expect(report?.steps.map((s) => [s.name, s.ok, s.detail])).toEqual([
      ['first', false, 'first failed'],
      ['later', true, null],
    ]);
  });

  it('a step whose input is missing is skipped, not passed', async () => {
    const refused = fakeServer({
      'POST /api/app/auth/device-sessions/exchange': () =>
        Response.json({ error: 'invalid_code' }, { status: 400 }),
    });
    const { exitCode, report } = await runJourney(options({ fetch: refused }));
    expect(exitCode).toBe(1);
    expect(report?.steps[0]).toMatchObject({ name: 'sign in', ok: false, detail: 'invalid_code' });
    expect(report?.steps[1]).toMatchObject({
      name: 'me',
      ok: false,
      detail: 'skipped: a signed-in session',
    });
  });

  it('a missing setting gives exit 2', async () => {
    const lines: string[] = [];
    const { exitCode, report } = await runJourney(
      options({
        env: { SCRIBEWORKS_JOURNEY_SERVER: 'https://scribe.example' },
        log: (m) => lines.push(m),
      }),
    );
    expect(exitCode).toBe(2);
    expect(report).toBeNull();
    expect(lines.join('\n')).toContain('SCRIBEWORKS_JOURNEY_CODE, SCRIBEWORKS_JOURNEY_VERIFIER');
  });

  it('a closer that never settles still ends with the report and exit 0', async () => {
    const logged: string[] = [];
    const hangs: Step = {
      name: 'opens something',
      run: async (context) => context.atEnd(() => new Promise<void>(() => undefined)),
    };
    const { exitCode, report } = await runJourney(
      options({ steps: [hangs], closeTimeoutMs: 20, log: (m) => logged.push(m) }),
    );
    expect(exitCode).toBe(0);
    expect(report?.steps).toHaveLength(1);
    expect(logged).toContain('Closing failed: did not finish in 20 ms');
  });

  it('atEnd runs after a failure', async () => {
    const closed: string[] = [];
    const opening: Step = {
      name: 'open',
      run: async (context) => context.atEnd(async () => void closed.push('closed')),
    };
    const { exitCode } = await runJourney(options({ steps: [opening, failing('boom')] }));
    expect(exitCode).toBe(1);
    expect(closed).toEqual(['closed']);
  });

  describe('olderServer', () => {
    const withOlder = (ran: string[]) =>
      failing('new endpoint', {
        olderServer: async () => void ran.push('older'),
      });

    it('olderServer runs only when the run failed against an older server', async () => {
      const ran: string[] = [];
      const { exitCode, report } = await runJourney(
        options({
          env: { ...settings, SCRIBEWORKS_JOURNEY_OLDER: '1' },
          steps: [withOlder(ran)],
        }),
      );
      expect(ran).toEqual(['older']);
      expect(exitCode).toBe(0);
      expect(report?.steps[0]).toMatchObject({ ok: true, detail: 'older server' });
    });

    it('olderServer never runs otherwise', async () => {
      const ran: string[] = [];
      const passing = ok('passes', { olderServer: async () => void ran.push('passing') });
      const { exitCode } = await runJourney(
        options({
          env: { ...settings, SCRIBEWORKS_JOURNEY_OLDER: '1' },
          steps: [passing],
        }),
      );
      expect(exitCode).toBe(0);
      // Without the variable, a failing step doesn't fall back either.
      const failed = await runJourney(options({ steps: [withOlder(ran)] }));
      expect(failed.exitCode).toBe(1);
      expect(ran).toEqual([]);
    });
  });
});
