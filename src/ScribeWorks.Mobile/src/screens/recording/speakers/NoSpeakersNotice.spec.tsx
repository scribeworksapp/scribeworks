import { fireEvent, render, screen } from '@testing-library/react-native';
import { NoSpeakersNotice } from './NoSpeakersNotice';

describe('NoSpeakersNotice', () => {
  it('Notice_WhenThePhoneHasTheFile_ShouldOfferUploadForThisOne', async () => {
    const onUploadOnce = jest.fn();
    await render(<NoSpeakersNotice hasLocalAudio uploading={false} onUploadOnce={onUploadOnce} />);
    await fireEvent.press(screen.getByText('Upload audio for this one'));
    expect(onUploadOnce).toHaveBeenCalledTimes(1);
  });

  it('Notice_WhenThePhoneCopyIsGone_ShouldSayItCannotBeUploaded', async () => {
    await render(
      <NoSpeakersNotice hasLocalAudio={false} uploading={false} onUploadOnce={jest.fn()} />,
    );
    expect(screen.getByText(/can't be uploaded/)).toBeOnTheScreen();
    expect(screen.queryByText('Upload audio for this one')).toBeNull();
  });

  it('Notice_WhileUploading_ShouldSayUploadingAudio', async () => {
    await render(<NoSpeakersNotice hasLocalAudio uploading onUploadOnce={jest.fn()} />);
    expect(screen.getByText('Uploading audio…')).toBeOnTheScreen();
    expect(screen.queryByText('Upload audio for this one')).toBeNull();
  });
});
