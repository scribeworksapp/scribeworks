import { render, screen } from '@testing-library/react-native';
import { useReducedMotion } from 'react-native-reanimated';
import { StatePill } from './StatePill';

describe('StatePill motion', () => {
  afterEach(() => jest.mocked(useReducedMotion).mockReturnValue(false));

  it('StatePill: cross-fades to a new label', async () => {
    const { rerender } = await render(<StatePill stage="queued" />);
    expect(screen.getByText('Queued').props.entering).toBeDefined();

    await rerender(<StatePill stage="transcribing" />);

    expect(screen.queryByText('Queued')).toBeNull();
    expect(screen.getByText('Transcribing').props.entering).toBeDefined();
  });

  it('StatePill: swaps without a fade under Reduce Motion', async () => {
    jest.mocked(useReducedMotion).mockReturnValue(true);

    await render(<StatePill stage="queued" />);

    expect(screen.getByText('Queued').props.entering).toBeUndefined();
  });
});
