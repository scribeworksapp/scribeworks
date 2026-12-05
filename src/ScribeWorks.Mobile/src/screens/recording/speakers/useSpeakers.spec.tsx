import { act, renderHook, waitFor } from '@testing-library/react-native';
import type { ReactNode } from 'react';
import { createFakeSpeakersApi } from '../../../core/speakers/fakeSpeakersApi';
import type { RecordingSpeakers, SpeakersApi } from '../../../core/speakers/SpeakersApi';
import { ApiFailure } from '../../../core/upload/RecordingsApi';
import { ServicesProvider } from '../../../services/ServicesProvider';
import { speakersReloadMs, useSpeakers } from './useSpeakers';

function wrapperFor(speakers: SpeakersApi) {
  return function Wrapper({ children }: { children: ReactNode }) {
    return <ServicesProvider overrides={{ speakers }}>{children}</ServicesProvider>;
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
});
