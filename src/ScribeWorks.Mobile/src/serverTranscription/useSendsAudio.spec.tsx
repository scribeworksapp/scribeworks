import { act, render, screen } from '@testing-library/react-native';
import { Text } from 'react-native';
import { createFakeServerTranscriptionSettings } from '../core/transcription/fakeServerTranscriptionSettings';
import { fakeOptions } from '../core/transcription/fakeTranscriptionApi';
import { createFakeUploadSettings } from '../core/upload/fakeUpload';
import { ServicesProvider } from '../services/ServicesProvider';
import { useProcessingSummary } from '../settings/summaries/processing';
import { useSendsAudio } from './useSendsAudio';

function Probe() {
  return (
    <>
      <Text>{`sends ${useSendsAudio()}`}</Text>
      <Text>{useProcessingSummary().text}</Text>
    </>
  );
}

it('says audio is sent while the server transcribes, whatever Upload audio says', async () => {
  const uploadSettings = createFakeUploadSettings();
  await uploadSettings.set({ uploadAudio: false });
  const serverTranscriptionSettings = createFakeServerTranscriptionSettings({ on: true });
  await render(
    <ServicesProvider
      overrides={{
        uploadSettings,
        serverTranscriptionSettings,
        transcriptionOptions: {
          get: () => fakeOptions,
          ready: async () => undefined,
          subscribe: () => () => undefined,
          refresh: async () => undefined,
        },
      }}
    >
      <Probe />
    </ServicesProvider>,
  );
  expect(screen.getByText('sends true')).toBeOnTheScreen();
  expect(screen.queryByText(/text only/)).toBeNull();

  await act(async () => serverTranscriptionSettings.set({ on: false }));
  expect(screen.getByText('sends false')).toBeOnTheScreen();
  expect(screen.getByText(/text only/)).toBeOnTheScreen();

  await act(async () => uploadSettings.set({ uploadAudio: true }));
  expect(screen.getByText('sends true')).toBeOnTheScreen();
});
