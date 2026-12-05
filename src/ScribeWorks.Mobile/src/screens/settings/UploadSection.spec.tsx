import { fireEvent, render, screen } from '@testing-library/react-native';
import { createFakeUploadSettings } from '../../core/upload/fakeUpload';
import { ServicesProvider } from '../../services/ServicesProvider';
import { UploadSection } from './UploadSection';

describe('upload settings', () => {
  it('toggles persist', async () => {
    const uploadSettings = createFakeUploadSettings();
    await render(
      <ServicesProvider overrides={{ uploadSettings }}>
        <UploadSection />
      </ServicesProvider>,
    );
    expect(uploadSettings.get()).toMatchObject({ uploadAudio: true, useMobileData: false });

    await fireEvent(screen.getByLabelText('Upload audio'), 'valueChange', false);
    await fireEvent(screen.getByLabelText('Use mobile data'), 'valueChange', true);
    await fireEvent.press(screen.getByText('Keep audio on phone'));
    await fireEvent.press(screen.getByText('90 days'));

    expect(uploadSettings.get()).toEqual({
      uploadAudio: false,
      useMobileData: true,
      keepAudioDays: 90,
    });
    expect(screen.getByText('90 days')).toBeOnTheScreen();
  });
});
