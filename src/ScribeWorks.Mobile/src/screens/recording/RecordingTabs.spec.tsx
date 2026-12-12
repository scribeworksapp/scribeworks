import { fireEvent, render, screen } from '@testing-library/react-native';
import { Text } from 'react-native';
import { RecordingTabs } from './RecordingTabs';

describe('RecordingTabs', () => {
  it('RecordingTabs: switches tab and underlines it', async () => {
    const onPick = jest.fn();
    await render(<RecordingTabs tab="summary" onPick={onPick} />);
    const summary = screen.getByRole('tab', { name: 'Summary' });
    const transcript = screen.getByRole('tab', { name: 'Transcript' });
    expect(summary).toBeSelected();
    expect(transcript).not.toBeSelected();
    expect(summary).toHaveStyle({ borderBottomWidth: 2 });
    expect(summary).not.toHaveStyle({ borderBottomColor: 'transparent' });
    expect(transcript).toHaveStyle({ borderBottomColor: 'transparent' });
    await fireEvent.press(transcript);
    expect(onPick).toHaveBeenCalledWith('transcript');
  });

  it('RecordingTabs: draws the right slot', async () => {
    await render(
      <RecordingTabs tab="transcript" onPick={jest.fn()} right={<Text>Clean</Text>}>
        <Text>Body</Text>
      </RecordingTabs>,
    );
    expect(screen.getByText('Clean')).toBeOnTheScreen();
    expect(screen.getByText('Body')).toBeOnTheScreen();
  });
});
