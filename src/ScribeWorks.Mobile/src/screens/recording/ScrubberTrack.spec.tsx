import { render, screen } from '@testing-library/react-native';
import { StyleSheet } from 'react-native';
import * as reanimated from 'react-native-reanimated';
import { PLAYER_UPDATE_MS, ScrubberTrack, type ScrubberTrackProps } from './ScrubberTrack';

// The seek track.
const props: ScrubberTrackProps = {
  fraction: 0.25,
  playing: false,
  dragging: false,
  durationMs: 10_000,
  panHandlers: {},
  onWidth: () => undefined,
  color: '#000',
  trackColor: '#ccc',
  thumbSize: 12,
  trackHeight: 3,
  hitHeight: 24,
};

const style = (testID: string) => StyleSheet.flatten(screen.getByTestId(testID).props.style);

describe('ScrubberTrack', () => {
  it('paused, the fill and the dot sit where playback is', async () => {
    await render(<ScrubberTrack {...props} />);
    expect(style('recording-scrubber-fill').width).toBe('25%');
    expect(style('recording-scrubber-thumb').left).toBe('25%');
  });

  it('playing, they glide to where playback will be at the next report', async () => {
    const timing = jest.spyOn(reanimated, 'withTiming');
    await render(<ScrubberTrack {...props} playing />);
    expect(timing).toHaveBeenCalledWith(
      0.25 + PLAYER_UPDATE_MS / props.durationMs,
      expect.objectContaining({ duration: PLAYER_UPDATE_MS }),
    );
    timing.mockRestore();
  });

  it('dragging, they follow the finger without gliding', async () => {
    const timing = jest.spyOn(reanimated, 'withTiming');
    await render(<ScrubberTrack {...props} playing dragging fraction={0.6} />);
    expect(timing).not.toHaveBeenCalled();
    expect(style('recording-scrubber-thumb').left).toBe('60%');
    timing.mockRestore();
  });
});
