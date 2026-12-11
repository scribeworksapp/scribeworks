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
});
