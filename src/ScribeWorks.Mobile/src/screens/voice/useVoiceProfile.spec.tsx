import { act, renderHook, waitFor } from '@testing-library/react-native';
import type { ReactNode } from 'react';
import { createFakeVoiceProfileApi } from '../../core/voice/fakeVoiceProfileApi';
import { ServicesProvider } from '../../services/ServicesProvider';
import { useVoiceProfile } from './useVoiceProfile';

async function setup() {
  const voiceProfile = createFakeVoiceProfileApi();
  const calls: string[] = [];
  const page = voiceProfile.page;
  const remove = voiceProfile.remove;
  voiceProfile.page = async () => {
    calls.push('page');
    return page();
  };
  voiceProfile.remove = async () => {
    calls.push('remove');
    return remove();
  };
  const syncVoicePrint = async () => {
    calls.push('sync');
  };
  const wrapper = ({ children }: { children: ReactNode }) => (
    <ServicesProvider overrides={{ voiceProfile, syncVoicePrint }}>{children}</ServicesProvider>
  );
  return { voiceProfile, calls, ...(await renderHook(() => useVoiceProfile(), { wrapper })) };
}

describe('useVoiceProfile', () => {
  it('loads the page', async () => {
    const { result } = await setup();
    await waitFor(() => expect(result.current.state).toBe('loaded'));

    expect(result.current.page?.state).toBe('none');
    expect(result.current.error).toBeNull();
  });

  it('reload fetches again', async () => {
    const { result, voiceProfile, calls } = await setup();
    await waitFor(() => expect(result.current.state).toBe('loaded'));

    voiceProfile.pageResult = { ...voiceProfile.pageResult, state: 'off' };
    await act(() => result.current.reload());

    expect(calls).toEqual(['page', 'page']);
    expect(result.current.page?.state).toBe('off');
  });

  it('remove calls the API then syncVoicePrint', async () => {
    const { result, calls } = await setup();
    await waitFor(() => expect(result.current.state).toBe('loaded'));

    await act(() => result.current.remove());

    expect(calls).toEqual(['page', 'remove', 'sync']);
  });

  it('a failed load sets error and keeps the last page', async () => {
    const { result, voiceProfile } = await setup();
    await waitFor(() => expect(result.current.state).toBe('loaded'));

    voiceProfile.failNext('page', 'offline');
    await act(() => result.current.reload());

    expect(result.current.state).toBe('error');
    expect(result.current.error).toBe('No connection to the server');
    expect(result.current.page?.state).toBe('none');
  });
});
