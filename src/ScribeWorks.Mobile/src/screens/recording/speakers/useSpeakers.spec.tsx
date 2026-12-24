import { act, renderHook, waitFor } from '@testing-library/react-native';
import type { ReactNode } from 'react';
import { createFakePendingNames } from '../../../core/speakers/fakePendingNames';
import type { PendingNames } from '../../../core/speakers/PendingNames';
import { createFakeSpeakersApi } from '../../../core/speakers/fakeSpeakersApi';
import type { RecordingSpeakers, SpeakersApi } from '../../../core/speakers/SpeakersApi';
import { ApiFailure } from '../../../core/upload/RecordingsApi';
import { ServicesProvider } from '../../../services/ServicesProvider';
import { speakersReloadMs, useSpeakers } from './useSpeakers';

function wrapperFor(speakers: SpeakersApi, pendingNames: PendingNames = createFakePendingNames()) {
  return function Wrapper({ children }: { children: ReactNode }) {
    return <ServicesProvider overrides={{ speakers, pendingNames }}>{children}</ServicesProvider>;
  };
}

function withState(view: RecordingSpeakers, state: 'running' | 'done'): RecordingSpeakers {
  return { ...view, speakers: { ...view.speakers, state } };
}

describe('useSpeakers', () => {
  afterEach(() => jest.useRealTimers());

  it('loads on mount when there is a serverId', async () => {
    const api = createFakeSpeakersApi();
    const { result } = await renderHook(() => useSpeakers('server-1'), {
      wrapper: wrapperFor(api),
    });

    await waitFor(() => expect(result.current.state).toBe('done'));
    expect(api.calls).toEqual([{ method: 'get', args: ['server-1'] }]);
    expect(result.current.view?.speakers.rows).toHaveLength(4);
  });

  it('does not load without a serverId', async () => {
    const api = createFakeSpeakersApi();
    const { result } = await renderHook(() => useSpeakers(undefined), {
      wrapper: wrapperFor(api),
    });

    expect(result.current.state).toBe('none');
    expect(api.calls).toEqual([]);
  });

  it('a speaker state it does not know is not polled', async () => {
    jest.useFakeTimers();
    const fake = createFakeSpeakersApi();
    const first = await fake.get('server-1');
    let calls = 0;
    const api: SpeakersApi = {
      ...fake,
      get: async () => {
        calls += 1;
        return { ...first, speakers: { ...first.speakers, state: 'unknown' as const } };
      },
    };
    const { result } = await renderHook(() => useSpeakers('server-1'), {
      wrapper: wrapperFor(api),
    });
    await waitFor(() => expect(result.current.state).toBe('unknown'));
    await act(() => jest.advanceTimersByTimeAsync(speakersReloadMs * 3));
    expect(calls).toBe(1);
    expect(result.current.view?.speakers.rows.length).toBeGreaterThan(0);
  });

  it('reloads while queued or running, and stops once done', async () => {
    jest.useFakeTimers();
    const fake = createFakeSpeakersApi();
    const first = await fake.get('server-1');
    let calls = 0;
    const api: SpeakersApi = {
      ...fake,
      get: async () => {
        calls += 1;
        return withState(first, calls < 3 ? 'running' : 'done');
      },
    };
    const { result } = await renderHook(() => useSpeakers('server-1'), {
      wrapper: wrapperFor(api),
    });
    await waitFor(() => expect(result.current.state).toBe('running'));

    await act(() => jest.advanceTimersByTimeAsync(speakersReloadMs));
    expect(calls).toBe(2);
    await act(() => jest.advanceTimersByTimeAsync(speakersReloadMs));
    expect(calls).toBe(3);
    expect(result.current.state).toBe('done');
    await act(() => jest.advanceTimersByTimeAsync(speakersReloadMs * 3));
    expect(calls).toBe(3);
  });

  it('offline leaves the v1 screen with no error', async () => {
    const api = createFakeSpeakersApi();
    api.failWith('get', new ApiFailure('offline'));
    const { result } = await renderHook(() => useSpeakers('server-1'), {
      wrapper: wrapperFor(api),
    });

    await waitFor(() => expect(api.calls).toHaveLength(1));
    expect(result.current.state).toBe('none');
    expect(result.current.view).toBeNull();
  });

  it('rename gives the new name', async () => {
    const api = createFakeSpeakersApi();
    const { result } = await renderHook(() => useSpeakers('server-1'), {
      wrapper: wrapperFor(api),
    });
    await waitFor(() => expect(result.current.state).toBe('done'));

    await act(() => result.current.rename('speaker-3', 'Ines'));

    expect(result.current.view?.speakers.rows.find((r) => r.id === 'speaker-3')?.name).toBe('Ines');
  });

  it('a failed rename keeps the old name and rethrows the ApiFailure', async () => {
    const api = createFakeSpeakersApi();
    const { result } = await renderHook(() => useSpeakers('server-1'), {
      wrapper: wrapperFor(api),
    });
    await waitFor(() => expect(result.current.state).toBe('done'));
    const failure = new ApiFailure('server', 409, 'speakers_busy');
    api.failWith('name', failure);

    await expect(act(() => result.current.rename('speaker-1', 'Zed'))).rejects.toBe(failure);

    expect(result.current.view?.speakers.rows.find((r) => r.id === 'speaker-1')?.name).toBe(
      'Mara Okafor',
    );
  });

  it('keeps the old view while a refreshOn change reloads', async () => {
    const fake = createFakeSpeakersApi();
    let release: (() => void) | undefined;
    let slow = false;
    const api: SpeakersApi = {
      ...fake,
      get: async (id) => {
        if (slow) await new Promise<void>((r) => (release = r));
        return fake.get(id);
      },
    };
    const { result, rerender } = await renderHook(
      ({ on }: { on: boolean }) => useSpeakers('server-1', on),
      { wrapper: wrapperFor(api), initialProps: { on: false } },
    );
    await waitFor(() => expect(result.current.state).toBe('done'));

    slow = true;
    await rerender({ on: true });

    expect(result.current.view).not.toBeNull();
    expect(result.current.state).toBe('done');
    await act(async () => release?.());
    expect(result.current.state).toBe('done');
  });

  it('rename while offline waits on the phone and shows the name at once', async () => {
    const api = createFakeSpeakersApi();
    const pendingNames = createFakePendingNames();
    const { result } = await renderHook(() => useSpeakers('server-1'), {
      wrapper: wrapperFor(api, pendingNames),
    });
    await waitFor(() => expect(result.current.state).toBe('done'));
    api.failWith('name', new ApiFailure('offline'));

    await act(() => result.current.rename('speaker-3', 'Ines Cole'));

    expect(await pendingNames.list()).toEqual([
      { serverId: 'server-1', speakerId: 'speaker-3', name: 'Ines Cole' },
    ]);
    const row = result.current.view?.speakers.rows.find((r) => r.id === 'speaker-3');
    expect([row?.name, row?.label, row?.initials]).toEqual(['Ines Cole', 'Ines Cole', 'IC']);
  });

  it('rename online calls the API, applies the reply and queues nothing', async () => {
    const api = createFakeSpeakersApi();
    const pendingNames = createFakePendingNames();
    const { result } = await renderHook(() => useSpeakers('server-1'), {
      wrapper: wrapperFor(api, pendingNames),
    });
    await waitFor(() => expect(result.current.state).toBe('done'));

    await act(() => result.current.rename('speaker-3', 'Ines'));

    expect(api.calls.at(-1)).toEqual({ method: 'name', args: ['server-1', 'speaker-3', 'Ines'] });
    expect(result.current.view?.speakers.rows.find((r) => r.id === 'speaker-3')?.name).toBe('Ines');
    expect(await pendingNames.list()).toEqual([]);
  });

  it('rename still resolves when tidying the waiting queue fails after the server took the name', async () => {
    const api = createFakeSpeakersApi();
    const pendingNames: PendingNames = {
      ...createFakePendingNames(),
      remove: async () => {
        throw new Error('disk full');
      },
    };
    const { result } = await renderHook(() => useSpeakers('server-1'), {
      wrapper: wrapperFor(api, pendingNames),
    });
    await waitFor(() => expect(result.current.state).toBe('done'));

    await act(() => result.current.rename('speaker-3', 'Ines'));

    expect(result.current.view?.speakers.rows.find((r) => r.id === 'speaker-3')?.name).toBe('Ines');
  });

  it('a failure that is not offline is not queued', async () => {
    const api = createFakeSpeakersApi();
    const pendingNames = createFakePendingNames();
    const { result } = await renderHook(() => useSpeakers('server-1'), {
      wrapper: wrapperFor(api, pendingNames),
    });
    await waitFor(() => expect(result.current.state).toBe('done'));
    const failure = new ApiFailure('client', 404, 'not_found');
    api.failWith('name', failure);

    await expect(act(() => result.current.rename('speaker-3', 'Ines'))).rejects.toBe(failure);

    expect(await pendingNames.list()).toEqual([]);
  });

  it('a view loaded while a name is pending shows the pending name', async () => {
    const api = createFakeSpeakersApi();
    const pendingNames = createFakePendingNames();
    await pendingNames.add({ serverId: 'server-1', speakerId: 'speaker-3', name: 'Ines' });
    await pendingNames.add({ serverId: 'other', speakerId: 'speaker-1', name: 'Nope' });

    const { result } = await renderHook(() => useSpeakers('server-1'), {
      wrapper: wrapperFor(api, pendingNames),
    });

    await waitFor(() =>
      expect(result.current.view?.speakers.rows.find((r) => r.id === 'speaker-3')?.name).toBe(
        'Ines',
      ),
    );
    expect(result.current.view?.speakers.rows.find((r) => r.id === 'speaker-1')?.name).toBe(
      'Mara Okafor',
    );
  });

  it('reads the view again once a waiting name has been sent', async () => {
    const api = createFakeSpeakersApi();
    const pendingNames = createFakePendingNames();
    await pendingNames.add({ serverId: 'server-1', speakerId: 'speaker-3', name: 'Ines' });
    const { result } = await renderHook(() => useSpeakers('server-1'), {
      wrapper: wrapperFor(api, pendingNames),
    });
    await waitFor(() => expect(api.calls).toHaveLength(1));
    await waitFor(() =>
      expect(result.current.view?.speakers.rows.find((r) => r.id === 'speaker-3')?.name).toBe(
        'Ines',
      ),
    );

    await act(async () => {
      await api.name('server-1', 'speaker-3', 'Ines');
      await pendingNames.remove({ serverId: 'server-1', speakerId: 'speaker-3' });
    });

    await waitFor(() => expect(api.calls.filter((c) => c.method === 'get')).toHaveLength(2));
  });

  it("a successful online rename removes that speaker's waiting name", async () => {
    const api = createFakeSpeakersApi();
    const pendingNames = createFakePendingNames();
    await pendingNames.add({ serverId: 'server-1', speakerId: 'speaker-3', name: 'Old' });
    await pendingNames.add({ serverId: 'server-1', speakerId: 'speaker-1', name: 'Keep' });
    const { result } = await renderHook(() => useSpeakers('server-1'), {
      wrapper: wrapperFor(api, pendingNames),
    });
    await waitFor(() => expect(result.current.state).toBe('done'));

    await act(() => result.current.rename('speaker-3', 'New'));

    expect(await pendingNames.list()).toEqual([
      { serverId: 'server-1', speakerId: 'speaker-1', name: 'Keep' },
    ]);
    await waitFor(() =>
      expect(result.current.view?.speakers.rows.find((r) => r.id === 'speaker-3')?.name).toBe(
        'New',
      ),
    );
  });

  it('clearing a name online removes its waiting name too', async () => {
    const api = createFakeSpeakersApi();
    const pendingNames = createFakePendingNames();
    await pendingNames.add({ serverId: 'server-1', speakerId: 'speaker-3', name: 'Old' });
    const { result } = await renderHook(() => useSpeakers('server-1'), {
      wrapper: wrapperFor(api, pendingNames),
    });
    await waitFor(() => expect(result.current.state).toBe('done'));

    await act(() => result.current.rename('speaker-3', null));

    expect(await pendingNames.list()).toEqual([]);
  });

  it.each([
    ['unauthorized', undefined],
    ['server', 503],
    ['client', 404],
  ] as const)(
    'a %s failure on read is surfaced, then cleared by a good read',
    async (kind, status) => {
      const api = createFakeSpeakersApi();
      api.failWith('get', new ApiFailure(kind, status));
      const { result } = await renderHook(() => useSpeakers('server-1'), {
        wrapper: wrapperFor(api),
      });

      await waitFor(() => expect(result.current.failure?.kind).toBe(kind));
      expect(result.current.state).toBe('none');

      api.failWith('get', null);
      await act(() => result.current.reload());
      expect(result.current.failure).toBeNull();
      expect(result.current.state).toBe('done');
    },
  );

  it('an offline read stays silent', async () => {
    const api = createFakeSpeakersApi();
    api.failWith('get', new ApiFailure('offline'));
    const { result } = await renderHook(() => useSpeakers('server-1'), {
      wrapper: wrapperFor(api),
    });

    await waitFor(() => expect(api.calls).toHaveLength(1));
    expect(result.current.failure).toBeNull();
  });
});
