import { fireEvent, render, screen } from '@testing-library/react-native';
import { StopSetupSheet } from './StopSetupSheet';

describe('StopSetupSheet', () => {
  it('StopSheetKeepGoingAndStopCallTheirHandlers', async () => {
    const onKeepGoing = jest.fn();
    const onStop = jest.fn();
    await render(<StopSetupSheet visible onKeepGoing={onKeepGoing} onStop={onStop} />);
    expect(await screen.findByText('Stop setting up?')).toBeTruthy();

    await fireEvent.press(screen.getByText('Keep going'));
    expect(onKeepGoing).toHaveBeenCalledTimes(1);
    expect(onStop).not.toHaveBeenCalled();

    await fireEvent.press(screen.getByText('Stop for now'));
    expect(onStop).toHaveBeenCalledTimes(1);
    expect(onKeepGoing).toHaveBeenCalledTimes(1);
  });
});
