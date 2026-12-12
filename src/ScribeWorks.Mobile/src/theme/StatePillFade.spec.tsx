import { render, screen } from '@testing-library/react-native';
import { useReducedMotion } from 'react-native-reanimated';
import { StyleSheet } from 'react-native';
import { StatePill } from './StatePill';

describe('StatePill motion', () => {
  afterEach(() => jest.mocked(useReducedMotion).mockReturnValue(false));

  it('StatePill: cross-fades to a new label', async () => {
    const { rerender } = await render(<StatePill stage="queued" />);
    expect(screen.getByTestId('pill-label-queued').props.entering).toBeDefined();

    await rerender(<StatePill stage="transcribing" />);

    expect(screen.queryByText('Queued')).toBeNull();
    expect(screen.getByTestId('pill-label-transcribing').props.entering).toBeDefined();
  });

  it('StatePill: uses the caption type and the pill radius', async () => {
    await render(<StatePill stage="queued" />);

    const text = StyleSheet.flatten(screen.getByText('Queued').props.style);
    expect(text).toMatchObject({ fontSize: 11, lineHeight: 14 });
    expect(StyleSheet.flatten(screen.getByTestId('state-pill-queued').props.style)).toMatchObject({
      borderRadius: 999,
      paddingHorizontal: 7,
    });
  });

  it('StatePill: swaps without a fade under Reduce Motion', async () => {
    jest.mocked(useReducedMotion).mockReturnValue(true);

    await render(<StatePill stage="queued" />);

    expect(screen.getByTestId('pill-label-queued').props.entering).toBeUndefined();
  });

  it('StatePill: caps font scaling like other chrome text', async () => {
    await render(<StatePill stage="queued" />);

    expect(screen.getByText('Queued').props.maxFontSizeMultiplier).toBe(1.2);
  });
});
