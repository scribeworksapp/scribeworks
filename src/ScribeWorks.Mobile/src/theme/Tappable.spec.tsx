import { fireEvent, render, screen } from '@testing-library/react-native';
import * as Haptics from 'expo-haptics';
import { Text } from 'react-native';
import { Tappable } from './Tappable';

describe('Tappable', () => {
  beforeEach(() => jest.clearAllMocks());

  it('Tappable: shows the pressed style while pressed', async () => {
    await render(
      <Tappable testID="t" pressedStyle={{ backgroundColor: 'red' }}>
        <Text>x</Text>
      </Tappable>,
    );

    expect(screen.getByTestId('t')).not.toHaveStyle({ opacity: 0.6 });
    await fireEvent(screen.getByTestId('t'), 'pressIn');
    expect(screen.getByTestId('t')).toHaveStyle({ opacity: 0.6, backgroundColor: 'red' });
    expect(screen.getByTestId('t')).toHaveStyle({ transform: [{ scale: 0.97 }] });
    await fireEvent(screen.getByTestId('t'), 'pressOut');
    expect(screen.getByTestId('t')).not.toHaveStyle({ opacity: 0.6 });
  });

  it('Tappable: ignores presses while busy', async () => {
    const onPress = jest.fn();
    await render(
      <Tappable testID="t" busy onPress={onPress} haptic="medium">
        <Text>x</Text>
      </Tappable>,
    );

    await fireEvent.press(screen.getByTestId('t'));

    expect(onPress).not.toHaveBeenCalled();
    expect(Haptics.impactAsync).not.toHaveBeenCalled();
    expect(screen.getByTestId('t')).toBeBusy();
  });

  it('Tappable: icon shape gets a 44 dp hit area', async () => {
    await render(
      <Tappable testID="t" shape="icon" style={{ width: 24, height: 24 }}>
        <Text>x</Text>
      </Tappable>,
    );

    const node = screen.getByTestId('t');
    expect(node.props.hitSlop).toEqual({ top: 10, bottom: 10, left: 10, right: 10 });
  });

  it('Tappable: plays its haptic on press', async () => {
    const onPress = jest.fn();
    await render(
      <Tappable testID="t" haptic="medium" onPress={onPress}>
        <Text>x</Text>
      </Tappable>,
    );

    await fireEvent.press(screen.getByTestId('t'));

    expect(onPress).toHaveBeenCalledTimes(1);
    expect(Haptics.impactAsync).toHaveBeenCalledWith(Haptics.ImpactFeedbackStyle.Medium);
  });

  it('Tappable: testOnly_pressed shows the pressed style', async () => {
    await render(
      <Tappable testID="t" testOnly_pressed>
        <Text>x</Text>
      </Tappable>,
    );

    expect(screen.getByTestId('t')).toHaveStyle({ opacity: 0.6 });
  });
});
