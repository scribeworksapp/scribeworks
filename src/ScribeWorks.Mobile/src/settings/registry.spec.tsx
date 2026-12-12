import { renderHook } from '@testing-library/react-native';
import { useVisibleSections } from './registry';

describe('useVisibleSections', () => {
  it('VisibleSetStaysTheSameAcrossRenders', async () => {
    const hook = await renderHook(() => useVisibleSections());
    const first = hook.result.current;
    await hook.rerender(undefined);
    expect(hook.result.current).toBe(first);
    expect(first.has('who-can-join')).toBe(false);
  });
});
