import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { StyleSheet } from 'react-native';
import * as Haptics from 'expo-haptics';
import { createFakeHapticsSettings } from '../core/haptics/fakeHapticsSettings';
import { ServicesProvider } from '../services/ServicesProvider';
import { SheetOption } from './SheetOption';

describe('SheetOption', () => {
  beforeEach(() => jest.clearAllMocks());

  it('shows a tick when selected and plays the selection haptic', async () => {
    const onPress = jest.fn();
    const hapticsSettings = createFakeHapticsSettings(true);
    const ui = (selected: boolean) => (
      <ServicesProvider overrides={{ hapticsSettings }}>
        <SheetOption
          label="Whisper small"
          detail="Multilingual"
          selected={selected}
          onPress={onPress}
        />
      </ServicesProvider>
    );
    const view = await render(ui(false));
    await act(async () => undefined);
    expect(screen.getByRole('radio', { name: 'Whisper small', selected: false })).toBeTruthy();
    await view.rerender(ui(true));
    expect(screen.getByRole('radio', { name: 'Whisper small', selected: true })).toBeTruthy();
    await fireEvent.press(screen.getByRole('radio', { name: 'Whisper small' }));
    expect(onPress).toHaveBeenCalledTimes(1);
    expect(Haptics.selectionAsync).toHaveBeenCalledTimes(1);
  });

  it('is 48 high without a detail and 58 with one', async () => {
    const view = await render(<SheetOption label="Small" selected={false} onPress={jest.fn()} />);
    const height = () =>
      StyleSheet.flatten(screen.getByRole('radio', { name: 'Small' }).props.style).height;
    expect(height()).toBe(48);
    await view.rerender(
      <SheetOption label="Small" detail="466 MB" selected={false} onPress={jest.fn()} />,
    );
    expect(height()).toBe(58);
  });
});
