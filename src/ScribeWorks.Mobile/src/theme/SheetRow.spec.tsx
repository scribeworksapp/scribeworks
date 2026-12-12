import { fireEvent, render, screen } from '@testing-library/react-native';
import { StyleSheet } from 'react-native';
import { SheetRow } from './SheetRow';
import { darkColors, lightColors } from './tokens';

describe('SheetRow', () => {
  it('danger rows use the danger colour', async () => {
    await render(<SheetRow label="Delete recording" icon="delete" danger onPress={jest.fn()} />);
    expect(StyleSheet.flatten(screen.getByText('Delete recording').props.style).color).toBe(
      lightColors.danger,
    );
    expect(darkColors.danger).not.toBe(lightColors.danger);
  });

  it('uses the detail as the accessibility hint', async () => {
    await render(
      <SheetRow label="Share summary" detail="As text, to any app" onPress={jest.fn()} />,
    );
    expect(screen.getByRole('button', { name: 'Share summary' }).props.accessibilityHint).toBe(
      'As text, to any app',
    );
  });

  it('is 48 high, 58 with a detail', async () => {
    const view = await render(<SheetRow label="Rename" onPress={jest.fn()} />);
    const height = () =>
      StyleSheet.flatten(screen.getByRole('button', { name: 'Rename' }).props.style).height;
    expect(height()).toBe(48);
    await view.rerender(<SheetRow label="Rename" detail="Edit" onPress={jest.fn()} />);
    expect(height()).toBe(58);
  });

  it('presses through when idle', async () => {
    const onPress = jest.fn();
    await render(<SheetRow label="Rename" onPress={onPress} />);
    await fireEvent.press(screen.getByRole('button', { name: 'Rename' }));
    expect(onPress).toHaveBeenCalledTimes(1);
  });

  it('busy ignores a second press', async () => {
    const onPress = jest.fn();
    const view = await render(<SheetRow label="Transcribe again" onPress={onPress} />);
    await fireEvent.press(screen.getByRole('button', { name: 'Transcribe again' }));
    await view.rerender(<SheetRow label="Transcribe again" onPress={onPress} busy />);
    await fireEvent.press(screen.getByRole('button', { name: 'Transcribe again' }));
    expect(onPress).toHaveBeenCalledTimes(1);
  });
});
