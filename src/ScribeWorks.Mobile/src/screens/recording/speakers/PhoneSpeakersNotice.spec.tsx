import { fireEvent, render, screen } from '@testing-library/react-native';
import { rowWithSpeakers } from '../../../core/recordings/speakerRows.fixture';
import { NoSpeakersNotice } from './NoSpeakersNotice';
import { PhoneSpeakersNotice } from './PhoneSpeakersNotice';

const ui = (
  speakers: NonNullable<ReturnType<typeof rowWithSpeakers>['speakers']>,
  hasLocalAudio = true,
) => (
  <NoSpeakersNotice
    hasLocalAudio={hasLocalAudio}
    uploading={false}
    onUploadOnce={jest.fn()}
    speakers={speakers}
  />
);

describe('PhoneSpeakersNotice', () => {
  it('S4 after two failed tries the server will find the speakers', async () => {
    const rec = rowWithSpeakers('failed', { speakers: { tries: 2, error: 'out of memory' } });
    await render(ui(rec.speakers!));
    expect(screen.getByText('Your server will find the speakers')).toBeOnTheScreen();
    expect(screen.getByText(/after two tries/)).toBeOnTheScreen();
  });

  it('S4 offers Upload audio for this one, and only a person presses it', async () => {
    const onUploadOnce = jest.fn();
    const rec = rowWithSpeakers('failed', { speakers: { tries: 2 } });
    await render(
      <PhoneSpeakersNotice
        speakers={rec.speakers!}
        hasLocalAudio
        uploading={false}
        onUploadOnce={onUploadOnce}
      />,
    );
    expect(onUploadOnce).not.toHaveBeenCalled();
    await fireEvent.press(screen.getByText('Upload audio for this one'));
    expect(onUploadOnce).toHaveBeenCalledTimes(1);
  });

  it('S5 a phone that is too slow says so', async () => {
    const rec = rowWithSpeakers('skipped', { speakers: { reason: 'too_slow' } });
    await render(ui(rec.speakers!));
    expect(screen.getByText(/too slow to find them/)).toBeOnTheScreen();
  });

  it('S11 missing models say they are not on the phone yet', async () => {
    const rec = rowWithSpeakers('skipped', { speakers: { reason: 'no_models' } });
    await render(ui(rec.speakers!));
    expect(screen.getByText(/speaker models aren't on this phone yet/)).toBeOnTheScreen();
  });

  it('S11 with the audio already uploading shows no button', async () => {
    const rec = rowWithSpeakers('skipped', { speakers: { reason: 'no_models' } });
    await render(
      <PhoneSpeakersNotice
        speakers={rec.speakers!}
        hasLocalAudio
        uploading
        onUploadOnce={jest.fn()}
      />,
    );
    expect(screen.queryByText('Upload audio for this one')).toBeNull();
    expect(screen.getByText(/after the audio uploads/)).toBeOnTheScreen();
  });

  it('the switch being off keeps the plain notice', async () => {
    const rec = rowWithSpeakers('skipped', { speakers: { reason: 'off' } });
    await render(ui(rec.speakers!));
    expect(screen.getByText('No speakers for this recording')).toBeOnTheScreen();
  });

  it('D15 offers Try again next to Upload audio when Upload audio is off', async () => {
    const onPress = jest.fn();
    const onUploadOnce = jest.fn();
    const rec = rowWithSpeakers('failed', { speakers: { tries: 2 } });
    await render(
      <PhoneSpeakersNotice
        speakers={rec.speakers!}
        hasLocalAudio
        uploading={false}
        onUploadOnce={onUploadOnce}
        tryAgain={{ progress: null, error: null, onPress }}
      />,
    );
    expect(screen.getByText('Upload audio for this one')).toBeOnTheScreen();
    await fireEvent.press(screen.getByText('Try again'));
    expect(onPress).toHaveBeenCalledTimes(1);
    expect(onUploadOnce).not.toHaveBeenCalled();
  });

  it('D15 with Upload audio on, only Try again shows', async () => {
    const rec = rowWithSpeakers('failed', { speakers: { tries: 2 } });
    await render(
      <PhoneSpeakersNotice
        speakers={rec.speakers!}
        hasLocalAudio
        uploading
        onUploadOnce={jest.fn()}
        tryAgain={{ progress: null, error: null, onPress: jest.fn() }}
      />,
    );
    expect(screen.getByText('Try again')).toBeOnTheScreen();
    expect(screen.queryByText('Upload audio for this one')).toBeNull();
  });

  it('D15 a running retry shows Finding speakers N% and no buttons', async () => {
    const rec = rowWithSpeakers('running', { speakers: { tries: 1 } });
    await render(
      <NoSpeakersNotice
        hasLocalAudio
        uploading={false}
        onUploadOnce={jest.fn()}
        speakers={rec.speakers!}
        tryAgain={{ progress: 0.4, error: null, onPress: jest.fn() }}
      />,
    );
    expect(screen.getByText('Finding speakers 40%')).toBeOnTheScreen();
    expect(screen.queryByText('Try again')).toBeNull();
    expect(screen.queryByText('Upload audio for this one')).toBeNull();
  });

  it('D15 a failed retry shows the error with Try again again', async () => {
    const rec = rowWithSpeakers('failed', { speakers: { tries: 2 } });
    await render(
      <PhoneSpeakersNotice
        speakers={rec.speakers!}
        hasLocalAudio
        uploading={false}
        onUploadOnce={jest.fn()}
        tryAgain={{ progress: null, error: 'out of memory', onPress: jest.fn() }}
      />,
    );
    expect(screen.getByText('out of memory')).toBeOnTheScreen();
    expect(screen.getByText('Try again')).toBeOnTheScreen();
  });

  it('D15 no tryAgain, no button', async () => {
    const rec = rowWithSpeakers('failed', { speakers: { tries: 2 } });
    await render(ui(rec.speakers!));
    expect(screen.queryByText('Try again')).toBeNull();
  });
});
