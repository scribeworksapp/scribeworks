import { describe, expect, it } from 'vitest';
import { golden } from '../../src/upload/goldenShape';
import { fakeServer, settings } from '../fakeServer';
import { runJourney } from '../main';
import { steps } from './index';
import { meStep } from './me';
import { signInStep } from './signIn';
import { uploadAgainStep } from './upload';
import { vocabularyAddStep } from './vocabulary';

const run = (
  steps: Parameters<typeof runJourney>[0]['steps'],
  routes: Parameters<typeof fakeServer>[0],
) =>
  runJourney({
    env: settings,
    app: '0.0.0',
    steps,
    fetch: fakeServer(routes),
    log: () => undefined,
  });

describe('the journey steps', () => {
  it("a step fails with the field's name when the reply lacks it", async () => {
    const me = golden('identity/me.json') as Record<string, unknown>;
    delete me.isAdmin;
    const { report } = await run([signInStep, meStep], {
      'GET /api/app/me': () => Response.json(me),
    });
    expect(report?.steps[1]).toMatchObject({ name: 'me', ok: false });
    expect(report?.steps[1]?.detail).toContain('$.isAdmin');
  });

  it('a step fails when a value comes back different', async () => {
    const { report } = await run([signInStep, vocabularyAddStep], {
      'POST /api/app/vocabulary': () =>
        Response.json(golden('vocabulary/add-result.json'), { status: 201 }),
    });
    expect(report?.steps[1]).toMatchObject({ name: 'vocabulary add', ok: false });
    expect(report?.steps[1]?.detail).toMatch(/^writeAs came back "kubectl", expected "[a-z]+"$/);
  });

  it('a step with a missing id is skipped, not crashed', async () => {
    const { exitCode, report } = await run([uploadAgainStep], {});
    expect(exitCode).toBe(1);
    expect(report?.steps[0]).toMatchObject({
      name: 'upload again',
      ok: false,
      detail: 'skipped: the uploaded recording',
    });
  });

  it('the full list is in the brief order, with unique names and no olderServer', () => {
    const names = steps.map((s) => s.name);
    expect(new Set(names).size).toBe(names.length);
    expect(names.indexOf('live connects')).toBeLessThan(names.indexOf('upload'));
    expect(names.indexOf('read back')).toBeLessThan(names.indexOf('live heard the upload'));
    expect(steps.filter((s) => s.olderServer)).toEqual([]);
  });
});
