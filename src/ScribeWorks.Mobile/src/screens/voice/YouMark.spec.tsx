import { render, screen } from '@testing-library/react-native';
import { StyleSheet } from 'react-native';
import type { SpeakerRow } from '../../core/speakers/SpeakersApi';
import { YouMark } from './YouMark';

function rowWith(match: SpeakerRow['match']): SpeakerRow {
  return { match } as SpeakerRow;
}

describe('YouMark', () => {
  it('renders nothing without match', async () => {
    await render(<YouMark row={rowWith(null)} />);

    expect(screen.queryByTestId('you-mark')).toBeNull();
  });

  it('renders as no match for a match value this build does not know', async () => {
    await render(<YouMark row={rowWith('unknown')} />);

    expect(screen.queryByTestId('you-mark')).toBeNull();
  });

  it('shows You, the phone icon and the label when suggested', async () => {
    await render(<YouMark row={rowWith('suggested')} />);

    const chip = screen.getByTestId('you-mark');
    expect(chip.props.accessibilityLabel).toBe('You, from your voice profile on this phone');
    expect(StyleSheet.flatten(chip.props.style).borderStyle).toBe('dashed');
    expect(screen.getByText('You')).toBeTruthy();
    // The icon is a character of the icon font, drawn as hidden text before the word.
    const texts = screen.getAllByText(/./, { includeHiddenElements: true });
    expect(texts).toHaveLength(2);
    expect(StyleSheet.flatten(texts[0]?.props.style).fontSize).toBe(12);
  });
});
