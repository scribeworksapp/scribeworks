import { fireEvent, render, screen } from '@testing-library/react-native';
import { IconButton } from './IconButton';

describe('IconButton', () => {
  it('IconButton: disabled dims and ignores a press', async () => {
    const onPress = jest.fn();
    await render(
      <IconButton testID="i" icon="more" accessibilityLabel="More" disabled onPress={onPress} />,
    );

    expect(screen.getByTestId('i')).toHaveStyle({ opacity: 0.4 });
    await fireEvent.press(screen.getByTestId('i'));
    expect(onPress).not.toHaveBeenCalled();
  });
});
