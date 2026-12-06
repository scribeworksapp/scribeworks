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

describe('upload audio note', () => {
  it('says speakers need the audio', async () => {
    await render(
      <ServicesProvider overrides={{ uploadSettings: createFakeUploadSettings() }}>
        <UploadSection />
      </ServicesProvider>,
    );
    expect(
      screen.getByText(
        'Off keeps audio on this phone; only text is sent. Speakers need the audio.',
      ),
    ).toBeOnTheScreen();
  });
});

describe('keep audio picker', () => {
  it('opens on press, marks the current option and closes on pick', async () => {
    const uploadSettings = createFakeUploadSettings();
    await render(
      <ServicesProvider overrides={{ uploadSettings }}>
        <UploadSection />
      </ServicesProvider>,
    );
    expect(screen.queryAllByRole('radio')).toHaveLength(0);
    await fireEvent.press(screen.getByText('Keep audio on phone'));
    const options = screen.getAllByRole('radio');
    expect(options).toHaveLength(4);
    expect(screen.getByRole('radio', { name: '30 days', selected: true })).toBeOnTheScreen();
    await fireEvent.press(screen.getByRole('radio', { name: 'Forever' }));
    expect(screen.queryAllByRole('radio')).toHaveLength(0);
    expect(uploadSettings.get().keepAudioDays).toBe(0);
  });
});
