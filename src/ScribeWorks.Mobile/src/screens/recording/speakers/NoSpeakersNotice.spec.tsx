import { fireEvent, render, screen } from '@testing-library/react-native';
import { NoSpeakersNotice } from './NoSpeakersNotice';

describe('NoSpeakersNotice', () => {
  it('Notice_WhenThePhoneHasTheFile_ShouldOfferUploadForThisOne', async () => {
    const onUploadOnce = jest.fn();
    await render(<NoSpeakersNotice hasLocalAudio uploading={false} onUploadOnce={onUploadOnce} />);
    expect(screen.getByText('No speakers for this recording')).toBeOnTheScreen();
    expect(
      screen.getByText(
        "Your server finds speakers from the audio, and this recording's audio stayed on this phone (Upload audio is off).",
      ),
    ).toBeOnTheScreen();
    await fireEvent.press(screen.getByText('Upload audio for this one'));
    expect(onUploadOnce).toHaveBeenCalledTimes(1);
  });

  it('Notice_WhenThePhoneCopyIsGone_ShouldSayItCannotBeUploaded', async () => {
    await render(
      <NoSpeakersNotice hasLocalAudio={false} uploading={false} onUploadOnce={jest.fn()} />,
    );
    expect(screen.getByText('No speakers for this recording')).toBeOnTheScreen();
    expect(
      screen.getByText(
        "Your server finds speakers from the audio, and this recording's audio is no longer on this phone, so it can't be uploaded.",
      ),
    ).toBeOnTheScreen();
    expect(screen.queryByText('Upload audio for this one')).toBeNull();
  });

  it('Notice_WhileUploading_ShouldSayUploadingAudio', async () => {
    await render(<NoSpeakersNotice hasLocalAudio uploading onUploadOnce={jest.fn()} />);
    expect(screen.getByText('Uploading audio…')).toBeOnTheScreen();
    expect(screen.queryByText('Upload audio for this one')).toBeNull();
  });

  it('Notice_ShouldDrawThePeopleIconBesideTheTitle', async () => {
    await render(<NoSpeakersNotice hasLocalAudio uploading={false} onUploadOnce={jest.fn()} />);
    const title = screen.getByText('No speakers for this recording');
    // The icon is a glyph (hidden from accessibility) in the title's row, before the title.
    const row = title.parent;
    expect(row?.children.length).toBe(2);
    expect(row?.children[0]).not.toBe(title);
  });
});
