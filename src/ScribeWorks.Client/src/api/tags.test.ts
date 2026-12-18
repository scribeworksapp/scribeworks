import { afterEach, describe, expect, it, vi } from 'vitest';
import { ApiError } from './client';
import { tagsApi } from './tags';
import type { TagRow, TagsPage } from './tagsTypes';

const row: TagRow = {
  id: 't1',
  name: 'Hiring',
  description: 'Interviews.',
  colour: '#c23a9b',
  recordings: 3,
};
const page: TagsPage = { rows: [row], countLabel: '1 of 50 tags', fullLabel: null };
const input = { name: 'Hiring', description: 'Interviews.', colour: '#c23a9b' };

function stub(response: Response) {
  const fetchMock = vi.fn(async () => response);
  vi.stubGlobal('fetch', fetchMock);
  return fetchMock;
}
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

function call(fetchMock: ReturnType<typeof stub>) {
  const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
  return { url, method: init.method, body: init.body };
}

describe('tagsApi', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('lists with GET /api/tags', async () => {
    const f = stub(json(page));
    expect(await tagsApi.list()).toEqual(page);
    expect(call(f)).toMatchObject({ url: '/api/tags', method: 'GET' });
  });

  it('adds with POST /api/tags and the input as the body', async () => {
    const f = stub(json(row, 201));
    expect(await tagsApi.add(input)).toEqual(row);
    const sent = call(f);
    expect(sent).toMatchObject({ url: '/api/tags', method: 'POST' });
    expect(JSON.parse(sent.body as string)).toEqual(input);
  });

  it('updates with PUT /api/tags/{id}', async () => {
    const f = stub(json(row));
    await tagsApi.update('t 1', input);
    const sent = call(f);
    expect(sent).toMatchObject({ url: '/api/tags/t%201', method: 'PUT' });
    expect(JSON.parse(sent.body as string)).toEqual(input);
  });

  it('removes with DELETE /api/tags/{id} and reads the 204', async () => {
    const f = stub(new Response(null, { status: 204 }));
    expect(await tagsApi.remove('t1')).toBeUndefined();
    expect(call(f)).toMatchObject({ url: '/api/tags/t1', method: 'DELETE' });
  });

  it('puts a tag on a recording with PUT and no body', async () => {
    const f = stub(new Response(null, { status: 204 }));
    await tagsApi.putOn('r1', 't1');
    expect(call(f)).toMatchObject({
      url: '/api/recordings/r1/tags/t1',
      method: 'PUT',
      body: undefined,
    });
  });

  it('takes a tag off a recording with DELETE', async () => {
    const f = stub(new Response(null, { status: 204 }));
    await tagsApi.takeOff('r1', 't1');
    expect(call(f)).toMatchObject({ url: '/api/recordings/r1/tags/t1', method: 'DELETE' });
  });

  it('turns a 400 into an ApiError with its field', async () => {
    stub(json({ error: 'You already have a tag called Hiring.', field: 'name' }, 400));
    const error = await tagsApi.add(input).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(ApiError);
    expect(error).toMatchObject({
      message: 'You already have a tag called Hiring.',
      status: 400,
      field: 'name',
    });
  });

  it('turns the 409 into an ApiError with no field', async () => {
    stub(
      json({ error: 'You have 50 tags, the most you can have. Delete one to add another.' }, 409),
    );
    const error = await tagsApi.add(input).catch((e: unknown) => e);
    expect(error).toMatchObject({ status: 409, field: undefined });
  });
});
