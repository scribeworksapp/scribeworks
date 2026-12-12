import { renderHook } from '@testing-library/react-native';
import { useSettingsAttention } from './attention';

// No navigator in this spec; the summaries read on mount.
jest.mock('expo-router', () => jest.requireActual('../test-support/expoRouterFocus'));

const mockNeeds = { value: false };
jest.mock('./summaries/recording', () => ({
  useRecordingSummary: () => ({ text: 'Microphone off', needsAction: mockNeeds.value }),
}));

describe('useSettingsAttention', () => {
  it('AttentionIsTrueWhenAnyGroupNeedsAction', async () => {
    mockNeeds.value = false;
    const calm = await renderHook(() => useSettingsAttention());
    expect(calm.result.current).toBe(false);

    mockNeeds.value = true;
    const flagged = await renderHook(() => useSettingsAttention());
    expect(flagged.result.current).toBe(true);
  });
});
