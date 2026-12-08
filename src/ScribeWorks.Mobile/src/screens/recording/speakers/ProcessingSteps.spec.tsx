import { render, screen } from '@testing-library/react-native';
import { rowWithSpeakers } from '../../../core/recordings/speakerRows.fixture';
import { ProcessingSteps } from './ProcessingSteps';

describe('ProcessingSteps', () => {
  it('done speakers step then a running transcribing step', async () => {
    await render(
      <ProcessingSteps
        rec={rowWithSpeakers('done', {
          stage: 'transcribing',
          progress: 0.63,
          speakers: { count: 4, where: 'phone' },
        })}
      />,
    );
    expect(screen.getByTestId('processing-steps')).toBeOnTheScreen();
    expect(screen.getByText('Found 4 speakers')).toBeOnTheScreen();
    expect(screen.getByText('On this phone')).toBeOnTheScreen();
    expect(screen.getByText(/63%/)).toBeOnTheScreen();
    expect(screen.getByText('Upload')).toBeOnTheScreen();
  });

  it('a rail joins each step to the next, and none hangs below the last', async () => {
    await render(
      <ProcessingSteps rec={rowWithSpeakers('running', { stage: 'diarizing', progress: 0.4 })} />,
    );
    expect(screen.getByTestId('rail-speakers')).toBeOnTheScreen();
    expect(screen.getByTestId('rail-transcribe')).toBeOnTheScreen();
    expect(screen.queryByTestId('rail-upload')).not.toBeOnTheScreen();
  });

  it('a running speakers step shows its own percent and holds the later steps', async () => {
    await render(
      <ProcessingSteps rec={rowWithSpeakers('running', { stage: 'diarizing', progress: 0.4 })} />,
    );
    expect(screen.getByText('Finding speakers')).toBeOnTheScreen();
    expect(screen.getByText('40%')).toBeOnTheScreen();
    expect(screen.getByText('Next')).toBeOnTheScreen();
  });

  it('a failed speakers step says so and transcribing carries on', async () => {
    await render(
      <ProcessingSteps rec={rowWithSpeakers('failed', { stage: 'transcribing', progress: 0.1 })} />,
    );
    expect(screen.getByText("This phone couldn't find the speakers")).toBeOnTheScreen();
    expect(screen.getByText(/10%/)).toBeOnTheScreen();
  });

  it('a skipped speakers step says the server finds them', async () => {
    await render(
      <ProcessingSteps
        rec={rowWithSpeakers('skipped', { stage: 'transcribing', progress: 0.1 })}
      />,
    );
    expect(screen.getByText('Not finding speakers on this phone')).toBeOnTheScreen();
    expect(screen.getByText('Your server can find them if it gets the audio.')).toBeOnTheScreen();
  });

  it('renders nothing once the recording is synced', async () => {
    await render(<ProcessingSteps rec={rowWithSpeakers('done', { stage: 'uploaded' })} />);
    expect(screen.queryByTestId('processing-steps')).toBeNull();
  });
});
