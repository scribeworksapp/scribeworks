import { afterEach, describe, expect, it } from 'vitest';
import { stubContract } from './stubContract';

describe('stubContract', () => {
  let restore = () => {};
  afterEach(() => restore());

  it('serves golden file for route', async () => {
    restore = stubContract({ 'GET /api/example': '__fixtures__/example.json' });

    const response = await fetch('/api/example');

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ hello: 'golden' });
  });

  it('serves a status with no file', async () => {
    restore = stubContract({ 'DELETE /api/example': { status: 204 } });

    const response = await fetch('/api/example', { method: 'DELETE' });

    expect(response.status).toBe(204);
  });

  it('missing file fails only that test', async () => {
    restore = stubContract({
      'GET /api/missing': 'nowhere/absent.json',
      'GET /api/example': '__fixtures__/example.json',
    });

    await expect(fetch('/api/missing')).rejects.toThrow('no golden file "nowhere/absent.json"');
    expect((await fetch('/api/example')).status).toBe(200);
  });
});
