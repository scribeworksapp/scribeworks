import { render, screen } from '@testing-library/react-native';
import { HighlightedText, matchRanges } from './HighlightedText';

describe('HighlightedText', () => {
  it('MatchedLettersAreHighlighted', async () => {
    await render(<HighlightedText text="While the phone is locked" query="lock" />);

    const hits = screen.getAllByTestId('highlight');
    expect(hits).toHaveLength(1);
    expect(hits[0]).toHaveTextContent('lock');
    expect(screen.getByText('While the phone is', { exact: false })).toBeOnTheScreen();
  });

  it('highlights every word of the query, ignoring case and accents', () => {
    expect(matchRanges('Café Upload', 'CAFE up')).toEqual([
      [0, 4],
      [5, 7],
    ]);
  });

  it('merges overlapping matches and draws no highlight without one', async () => {
    expect(matchRanges('uploads', 'up upl')).toEqual([[0, 3]]);
    await render(<HighlightedText text="Nothing here" query="zzz" />);
    expect(screen.queryByTestId('highlight')).toBeNull();
  });
});
