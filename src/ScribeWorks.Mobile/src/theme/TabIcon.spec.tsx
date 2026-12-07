import { render, screen } from '@testing-library/react-native';
import { StyleSheet } from 'react-native';
import { Icon } from './TabIcon';

// The glyph is a character of the icon font, drawn as hidden text.
const glyph = () => screen.getByText(/./, { includeHiddenElements: true });

describe('Icon', () => {
  it('Icon: draws a glyph in the colour and size given', async () => {
    await render(<Icon name="recordings" color="#123456" size={30} />);

    const style = StyleSheet.flatten(glyph().props.style);
    expect(style.color).toBe('#123456');
    expect(style.fontSize).toBe(30);
  });

  it('Icon: is 24 wide by default', async () => {
    await render(<Icon name="sources" color="#000000" />);

    expect(StyleSheet.flatten(glyph().props.style).fontSize).toBe(24);
  });

  it('TabIcon_Lock_Renders', async () => {
    await render(<Icon name="lock" color="#123456" />);

    expect(glyph()).toBeOnTheScreen();
    expect(StyleSheet.flatten(glyph().props.style).color).toBe('#123456');
  });

  it('Icon: each role has its own glyph', async () => {
    const drawn = new Set<string>();
    for (const name of ['recordings', 'sources', 'settings'] as const) {
      const { unmount } = await render(<Icon name={name} color="#000000" />);
      drawn.add(String(glyph().props.children));
      await unmount();
    }

    expect(drawn.size).toBe(3);
  });
});
