import { fireEvent, render, screen } from '@testing-library/react-native';
import * as Haptics from 'expo-haptics';
import { Chip } from './Chip';

describe('Chip', () => {
  it('Chip: plays the selection haptic', async () => {
    const onPress = jest.fn();
    await render(<Chip label="Recorder 5" onPress={onPress} />);

    await fireEvent.press(screen.getByRole('button', { name: 'Recorder 5' }));

    expect(onPress).toHaveBeenCalledTimes(1);
    expect(Haptics.selectionAsync).toHaveBeenCalledTimes(1);
  });

  it('Chip: disabled dims and ignores a press', async () => {
    const onPress = jest.fn();
    await render(<Chip testID="c" label="Recorder 5" disabled onPress={onPress} />);

    expect(screen.getByTestId('c')).toHaveStyle({ opacity: 0.4 });
    await fireEvent.press(screen.getByTestId('c'));
    expect(onPress).not.toHaveBeenCalled();
  });
});
