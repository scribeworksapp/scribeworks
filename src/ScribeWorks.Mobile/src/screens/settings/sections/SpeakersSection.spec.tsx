import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { StyleSheet, type StyleProp, type ViewStyle } from 'react-native';
import type { ModelState, ModelStore } from '../../../core/transcribe/ModelStore';
import { createFakeModelStore } from '../../../core/transcribe/fakeTranscribe';
import { createFakeUploadSettings } from '../../../core/upload/fakeUpload';
import { createFakeSpeakerSettings } from '../../../core/speakers/fakeSpeakerSettings';
import { ToastProvider } from '../../../theme';
import { ServicesProvider } from '../../../services/ServicesProvider';
import { SpeakersSection } from './SpeakersSection';

// The height of the row a text sits in: the first ancestor whose style sets one.
function rowHeight(element: ReturnType<typeof screen.getByText>): number | undefined {
  for (let node: typeof element | null = element; node; node = node.parent) {
    const style = StyleSheet.flatten(node.props.style as StyleProp<ViewStyle>);
    // Two-line rows have a least height: they grow with the text size.
    const height = style?.minHeight ?? style?.height;
    if (typeof height === 'number') return height;
  }
  return undefined;
}

function storeWith(state: ModelState): ModelStore {
  return { ...createFakeModelStore(), state: () => state };
}

const renderSection = (models: ModelStore) =>
  render(
    <ToastProvider>
      <ServicesProvider overrides={{ models }}>
        <SpeakersSection />
      </ServicesProvider>
    </ToastProvider>,
  );

describe('transcription settings: P6 rows and S2 sheet', () => {
  it('TranscriptionSection: two-line rows are 56 dp', async () => {
    await renderSection(storeWith({ status: 'ready', progress: 1 }));
    for (const title of ['Find speakers on this phone', 'Speaker models']) {
      expect(rowHeight(screen.getByText(title))).toBe(56);
    }
  });

  it('TranscriptionSection: Find speakers uses the one-line D15 wording', async () => {
    await renderSection(storeWith({ status: 'ready', progress: 1 }));
    expect(screen.getByText('Off: your server finds them')).toBeOnTheScreen();
  });
});

describe('speakers on this phone', () => {
  const renderWith = async (
    speakerModels: ModelStore,
    speakerSettings = createFakeSpeakerSettings(),
  ) => {
    await render(
      <ToastProvider>
        <ServicesProvider
          overrides={{ models: createFakeModelStore(), speakerModels, speakerSettings }}
        >
          <SpeakersSection />
        </ServicesProvider>
      </ToastProvider>,
    );
    return speakerSettings;
  };

  it('find speakers is on by default and persists a change', async () => {
    const settings = await renderWith(storeWith({ status: 'ready', progress: 1 }));
    const toggle = () => screen.getByRole('switch', { name: 'Find speakers on this phone' });
    expect(toggle()).toBeChecked();
    // Design-driven (SCR-1133): the native Switch is the shared Toggle, which is pressed, not sent a valueChange.
    await fireEvent.press(toggle());
    await waitFor(() => expect(settings.get().onPhone).toBe(false));
    expect(toggle()).not.toBeChecked();
  });

  it('TranscriptionSection: a toggle rolls back with a toast when the save fails', async () => {
    const settings = createFakeSpeakerSettings();
    settings.set = () => Promise.reject(new Error('disk full'));
    await renderWith(storeWith({ status: 'ready', progress: 1 }), settings);
    const toggle = () => screen.getByRole('switch', { name: 'Find speakers on this phone' });

    await fireEvent.press(toggle());

    expect(await screen.findByText("Couldn't save that setting. Try again.")).toBeOnTheScreen();
    expect(toggle()).toBeChecked();
  });

  it('says nobody finds speakers when this phone and the server both cannot', async () => {
    const uploadSettings = createFakeUploadSettings();
    await uploadSettings.set({ uploadAudio: false });
    await render(
      <ToastProvider>
        <ServicesProvider
          overrides={{
            models: createFakeModelStore(),
            speakerModels: storeWith({ status: 'ready', progress: 1 }),
            speakerSettings: createFakeSpeakerSettings({ onPhone: false }),
            uploadSettings,
          }}
        >
          <SpeakersSection />
        </ServicesProvider>
      </ToastProvider>,
    );
    expect(screen.getByText('Your server needs Upload audio, which is off')).toBeOnTheScreen();
  });

  it('speaker models row is missing, then downloads on press', async () => {
    const ensure = jest.fn().mockResolvedValue({ id: 'x', files: {} });
    await renderWith({ ...storeWith({ status: 'missing', progress: 0 }), ensure });
    expect(screen.getByText(/Not downloaded · 375 MB/)).toBeOnTheScreen();
    await fireEvent.press(screen.getByRole('button', { name: 'Download speaker models' }));
    expect(ensure).toHaveBeenCalledTimes(1);
  });

  it('speaker models row shows progress and cancels', async () => {
    const cancel = jest.fn();
    await renderWith({ ...storeWith({ status: 'downloading', progress: 0.4 }), cancel });
    // The bytes done, once, on one line; the bar carries the progress.
    expect(screen.getByText('150 of 375 MB')).toBeOnTheScreen();
    expect(screen.queryByText('40%')).not.toBeOnTheScreen();
    expect(screen.getByRole('progressbar', { name: 'Speaker models download' })).toBeOnTheScreen();
    await fireEvent.press(screen.getByRole('button', { name: 'Cancel speaker models download' }));
    expect(cancel).toHaveBeenCalledTimes(1);
  });

  it('speaker models row says ready', async () => {
    await renderWith(storeWith({ status: 'ready', progress: 1 }));
    expect(screen.getByText('On this phone · 375 MB')).toBeOnTheScreen();
    expect(screen.getByText('Ready')).toBeOnTheScreen();
  });

  it('speaker models row shows a failed download with its error', async () => {
    const ensure = jest.fn().mockRejectedValue(new Error('Checksum did not match'));
    await renderWith({ ...storeWith({ status: 'failed', progress: 0 }), ensure });
    expect(screen.getByText('Download failed · 375 MB')).toBeOnTheScreen();
    await fireEvent.press(screen.getByRole('button', { name: 'Download speaker models' }));
    expect(await screen.findByText('Checksum did not match')).toBeOnTheScreen();
  });

  it('voice-profile-row sits after the Find speakers switch', async () => {
    await renderSection(createFakeModelStore());
    const section = screen.getByTestId('section-settings-speakers');
    const names = (node: unknown): string[] => {
      const n = node as { props?: Record<string, unknown>; children?: unknown[] };
      const own = [n.props?.testID, n.props?.accessibilityLabel].filter(
        (v): v is string => typeof v === 'string',
      );
      return [...own, ...(n.children ?? []).flatMap(names)];
    };
    const order = names(section);
    expect(order).toContain('voice-profile-row');
    expect(order.indexOf('voice-profile-row')).toBeGreaterThan(
      order.indexOf('Find speakers on this phone'),
    );
  });
});
