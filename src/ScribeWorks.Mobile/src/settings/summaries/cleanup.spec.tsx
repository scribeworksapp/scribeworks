import { renderHook, waitFor } from '@testing-library/react-native';
import type { ReactNode } from 'react';
import { createFakeAiApi } from '../../core/ai/fakeAiApi';
import { createFakeRecordingsApi } from '../../core/upload/fakeUpload';
import { ServicesProvider } from '../../services/ServicesProvider';
import { useCleanupSummary } from './cleanup';

function run(notSetUp: boolean) {
  const ai = createFakeAiApi();
  const getAiSettings = ai.getAiSettings.bind(ai);
  ai.getAiSettings = async () => ({ ...(await getAiSettings()), notSetUp });
  return renderHook(() => useCleanupSummary(), {
    wrapper: ({ children }: { children: ReactNode }) => (
      <ServicesProvider overrides={{ ai, api: createFakeRecordingsApi() }}>
        {children}
      </ServicesProvider>
    ),
  });
}

describe('CleanupSummary', () => {
  it('reads the mode and what opens first, and is never red', async () => {
    const { result } = await run(false);
    await waitFor(() => expect(result.current.text).toBe('Light · opens Clean'));
    expect(result.current.needsAction).toBe(false);
  });

  it('CleanupSummaryWhenServerHasNoAi', async () => {
    const { result } = await run(true);
    await waitFor(() => expect(result.current.text).toBe('Not set up on your server'));
    expect(result.current.needsAction).toBe(false);
  });
});
