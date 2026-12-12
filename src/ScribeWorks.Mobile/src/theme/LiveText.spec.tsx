import { render, screen } from '@testing-library/react-native';
import { StyleSheet } from 'react-native';
import { LiveText } from './LiveText';

describe('LiveText', () => {
  it('LiveText reads its text and never its widest text', async () => {
    await render(<LiveText text="23 of 375 MB" widest="375 of 375 MB" />);

    expect(screen.getByText('23 of 375 MB')).toBeOnTheScreen();
    expect(screen.queryByText('375 of 375 MB')).toBeNull();
    expect(screen.getByText('375 of 375 MB', { includeHiddenElements: true })).toBeTruthy();
  });

  it('LiveText is one line with tabular digits', async () => {
    await render(<LiveText text="6%" widest="100%" testID="live" style={{ fontSize: 13 }} />);

    const shown = screen.getByTestId('live');
    expect(shown.props.numberOfLines).toBe(1);
    expect(StyleSheet.flatten(shown.props.style)).toMatchObject({
      fontSize: 13,
      fontVariant: ['tabular-nums'],
    });
    const sizer = screen.getByText('100%', { includeHiddenElements: true });
    expect(sizer.props.numberOfLines).toBe(1);
    expect(StyleSheet.flatten(sizer.props.style)).toMatchObject({ fontVariant: ['tabular-nums'] });
  });
});
