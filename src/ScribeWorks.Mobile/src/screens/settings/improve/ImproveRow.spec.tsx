import { act, fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import type { ReactNode } from 'react';
import { createFakeImproveTranscription } from '../../../core/account/fakeImproveTranscription';
import type { ImproveTranscriptionView } from '../../../core/account/ImproveTranscriptionApi';
import { ApiFailure } from '../../../core/upload/RecordingsApi';
import { createFakeSessionStore } from '../../../core/session/fakeSessionStore';
import { createFakeServerTranscriptionSettings } from '../../../core/transcription/fakeServerTranscriptionSettings';
import { fakeOptions } from '../../../core/transcription/fakeTranscriptionApi';
import { createFakeUploadSettings } from '../../../core/upload/fakeUpload';
import { ServicesProvider } from '../../../services/ServicesProvider';
import { ToastProvider } from '../../../theme';
import { UploadStorageSection } from '../sections/UploadStorageSection';

const name = 'Help improve transcription';

const sessionA = {
  serverUrl: 'https://scribe.example.com',
  secret: 'swd_a',
  deviceId: 'd1',
  me: {
    signedIn: true,
    name: 'A',
    email: 'a@example.com',
    photoUrl: null,
    state: 'approved',
    isAdmin: false,
  },
} as const;

const transcriptionOptions = {
  get: () => fakeOptions,
  ready: async () => undefined,
  subscribe: () => () => undefined,
  refresh: async () => undefined,
};

function setup(
  seed: Partial<ImproveTranscriptionView> = {},
  uploadAudio = true,
  serverTranscribes = false,
) {
  const session = createFakeSessionStore({ ...sessionA });
  const improveTranscription = createFakeImproveTranscription(seed);
  const uploadSettings = createFakeUploadSettings();
  void uploadSettings.set({ uploadAudio });
  const serverTranscriptionSettings = createFakeServerTranscriptionSettings({
    on: serverTranscribes,
  });
  const wrapper = ({ children }: { children: ReactNode }) => (
    <ToastProvider>
      <ServicesProvider
        overrides={{
          improveTranscription,
          uploadSettings,
          session,
          serverTranscriptionSettings,
          transcriptionOptions,
        }}
      >
        {children}
      </ServicesProvider>
    </ToastProvider>
  );
  return {
    improveTranscription,
    uploadSettings,
    session,
    serverTranscriptionSettings,
    wrapper,
  };
}

const joined = { joined: true, sinceLabel: 'On since 13 Dec 2026' };

describe('ImproveRow', () => {
  it('ImproveRow_TurnOn_OpensSheetAndJoinsOnlyOnTurnOn', async () => {
    const { improveTranscription, wrapper } = setup();
    await render(<UploadStorageSection />, { wrapper });

    const row = await screen.findByRole('switch', { name });
    expect(screen.getByText('Lets this server learn from your recordings')).toBeOnTheScreen();
    await fireEvent.press(row);

    expect(await screen.findByText('You can correct words on the web')).toBeOnTheScreen();
    expect(screen.getByText("Other people's voices are in your recordings too")).toBeOnTheScreen();
    expect(improveTranscription.sets).toEqual([]);
    expect(screen.getByRole('switch', { name })).not.toBeChecked();

    await fireEvent.press(screen.getByText('Not now'));
    expect(improveTranscription.sets).toEqual([]);

    await fireEvent.press(screen.getByRole('switch', { name }));
    await fireEvent.press(await screen.findByText('Turn on'));
    await waitFor(() => expect(improveTranscription.sets).toEqual([true]));
    await waitFor(() => expect(screen.getByRole('switch', { name })).toBeChecked());
    expect(screen.getByText('On for your account. Correct words on the web')).toBeOnTheScreen();
  });

  it('ImproveRow_UploadAudioOff_NotJoined_SaysNeedsUploadAudio', async () => {
    const { improveTranscription, wrapper } = setup({}, false);
    await render(<UploadStorageSection />, { wrapper });

    const row = await screen.findByRole('switch', { name });
    expect(screen.getByText('Needs Upload audio')).toBeOnTheScreen();
    expect(row).toBeDisabled();
    await fireEvent.press(row);
    expect(screen.queryByText('Turn on')).not.toBeOnTheScreen();
    expect(improveTranscription.sets).toEqual([]);
  });

  it('ImproveRow_JoinedElsewhere_UploadAudioOff_SaysNoAudio', async () => {
    const { wrapper } = setup(joined, false);
    await render(<UploadStorageSection />, { wrapper });

    expect(await screen.findByRole('switch', { name })).toBeChecked();
    expect(screen.getByText('On for your account. This phone sends no audio')).toBeOnTheScreen();
  });

  it('ImproveRow_UploadAudioOffButTheServerTranscribes_CanJoinUntilItStops', async () => {
    const { serverTranscriptionSettings, wrapper } = setup({}, false, true);
    await render(<UploadStorageSection />, { wrapper });

    expect(await screen.findByRole('switch', { name })).toBeEnabled();
    expect(screen.getByText('Lets this server learn from your recordings')).toBeOnTheScreen();
    expect(screen.getByRole('switch', { name: 'Upload audio' })).toBeDisabled();

    await act(async () => serverTranscriptionSettings.set({ on: false }));
    expect(screen.getByRole('switch', { name })).toBeDisabled();
    expect(screen.getByText('Needs Upload audio')).toBeOnTheScreen();
    const upload = screen.getByRole('switch', { name: 'Upload audio' });
    expect(upload).toBeEnabled();
    expect(upload).not.toBeChecked();
  });

  it('ImproveRow_JoinedAndTheServerTranscribes_DoesNotSayNoAudio', async () => {
    const { wrapper } = setup(joined, false, true);
    await render(<UploadStorageSection />, { wrapper });

    expect(
      await screen.findByText('On for your account. Correct words on the web'),
    ).toBeOnTheScreen();
  });

  it('ImproveRow_NoAudioOnServer_ShowsTheServersReasonAndCannotJoin', async () => {
    const { wrapper } = setup({
      canJoin: false,
      needsAudioLabel: 'Needs one recording with audio',
    });
    await render(<UploadStorageSection />, { wrapper });

    expect(await screen.findByRole('switch', { name })).toBeDisabled();
    expect(screen.getByText('Needs one recording with audio')).toBeOnTheScreen();
  });

  it('ImproveRow_ServerOff_Hidden', async () => {
    const { improveTranscription, wrapper } = setup({ shown: false, joined: true });
    await render(<UploadStorageSection />, { wrapper });

    await screen.findByRole('switch', { name: 'Upload audio' });
    await waitFor(() => expect(improveTranscription.view.shown).toBe(false));
    expect(screen.queryByRole('switch', { name })).not.toBeOnTheScreen();
    expect(screen.queryByText(name)).not.toBeOnTheScreen();
  });

  it('ImproveRow_TurnedOffByTheServerWhileJoining_ShowsTheStateNotTheCode', async () => {
    const { improveTranscription, wrapper } = setup();
    await render(<UploadStorageSection />, { wrapper });
    await fireEvent.press(await screen.findByRole('switch', { name }));
    await screen.findByText('Turn on');
    improveTranscription.view = { ...improveTranscription.view, shown: false };
    await fireEvent.press(screen.getByText('Turn on'));

    await waitFor(() => expect(screen.queryByRole('switch', { name })).not.toBeOnTheScreen());
    expect(screen.queryByText(/improve_transcription_off/)).not.toBeOnTheScreen();
    expect(screen.queryByText(/409/)).not.toBeOnTheScreen();
  });

  it('ImproveRow_ReadFailsAfterAnAnswer_KeepsTheLastKnownState', async () => {
    const { improveTranscription, wrapper } = setup(joined);
    const first = await render(<UploadStorageSection />, { wrapper });
    expect(await screen.findByRole('switch', { name })).toBeChecked();
    await first.unmount();

    improveTranscription.failWith = new ApiFailure('offline', undefined, 'No connection');
    await render(<UploadStorageSection />, { wrapper });
    expect(await screen.findByRole('switch', { name })).toBeChecked();
    expect(improveTranscription.sets).toEqual([]);
  });

  it('ImproveRow_FirstReadFails_StaysHidden', async () => {
    const { improveTranscription, wrapper } = setup(joined);
    improveTranscription.failWith = new ApiFailure('offline', undefined, 'No connection');
    await render(<UploadStorageSection />, { wrapper });

    await screen.findByRole('switch', { name: 'Upload audio' });
    expect(screen.queryByRole('switch', { name })).not.toBeOnTheScreen();
  });

  it('ImproveRow_AnotherAccountSignsIn_NeverShowsThePreviousOnesState', async () => {
    const { improveTranscription, session, wrapper } = setup(joined);
    await render(<UploadStorageSection />, { wrapper });
    expect(await screen.findByRole('switch', { name })).toBeChecked();

    improveTranscription.failWith = new ApiFailure('offline', undefined, 'No connection');
    await session.clear();
    await session.set({ ...sessionA, secret: 'swd_b' });

    await waitFor(() => expect(screen.queryByRole('switch', { name })).not.toBeOnTheScreen());
  });

  it('ImproveRow_TurnOff_AsksFirstAndLeavesOnlyOnTurnOff', async () => {
    const { improveTranscription, wrapper } = setup(joined);
    await render(<UploadStorageSection />, { wrapper });
    await waitFor(() => expect(screen.getByRole('switch', { name })).toBeChecked());

    await fireEvent.press(screen.getByRole('switch', { name }));
    expect(await screen.findByText('Stop helping improve transcription?')).toBeOnTheScreen();
    expect(screen.getByText(/If you turn this on again, they count again\./)).toBeOnTheScreen();
    expect(improveTranscription.sets).toEqual([]);

    await fireEvent.press(screen.getByText('Keep it on'));
    expect(improveTranscription.sets).toEqual([]);
    expect(screen.getByRole('switch', { name })).toBeChecked();

    await fireEvent.press(screen.getByRole('switch', { name }));
    await fireEvent.press(await screen.findByText('Turn off'));
    await waitFor(() => expect(improveTranscription.sets).toEqual([false]));
    await waitFor(() => expect(screen.getByRole('switch', { name })).not.toBeChecked());
  });
});

describe('Upload audio switch', () => {
  it('UploadAudioOff_WhenJoined_AsksAndTurnsBothOff', async () => {
    const { improveTranscription, uploadSettings, wrapper } = setup(joined);
    await render(<UploadStorageSection />, { wrapper });
    await waitFor(() => expect(screen.getByRole('switch', { name })).toBeChecked());

    await fireEvent.press(screen.getByRole('switch', { name: 'Upload audio' }));
    expect(await screen.findByText('Turn off Upload audio?')).toBeOnTheScreen();
    expect(
      screen.getByText(
        'This also turns off Help improve transcription for your whole account, because it needs the audio.',
      ),
    ).toBeOnTheScreen();
    expect(uploadSettings.get().uploadAudio).toBe(true);
    expect(improveTranscription.sets).toEqual([]);

    await fireEvent.press(screen.getByText('Keep both on'));
    expect(uploadSettings.get().uploadAudio).toBe(true);
    expect(screen.getByRole('switch', { name: 'Upload audio' })).toBeChecked();

    await fireEvent.press(screen.getByRole('switch', { name: 'Upload audio' }));
    await fireEvent.press(await screen.findByText('Turn both off'));
    await waitFor(() => expect(uploadSettings.get().uploadAudio).toBe(false));
    expect(improveTranscription.sets).toEqual([false]);
    expect(improveTranscription.view.joined).toBe(false);
  });

  it('UploadAudioOff_WhenJoined_FailsBothStayOn', async () => {
    const { improveTranscription, uploadSettings, wrapper } = setup(joined);
    await render(<UploadStorageSection />, { wrapper });
    await waitFor(() => expect(screen.getByRole('switch', { name })).toBeChecked());
    await fireEvent.press(screen.getByRole('switch', { name: 'Upload audio' }));
    await screen.findByText('Turn both off');

    improveTranscription.failWith = new ApiFailure('offline', undefined, 'No connection');
    await fireEvent.press(screen.getByText('Turn both off'));

    expect(await screen.findByText("Couldn't save that. Try again.")).toBeOnTheScreen();
    expect(uploadSettings.get().uploadAudio).toBe(true);
  });

  it('UploadAudioOff_WhenNotJoined_AsksNothing', async () => {
    const { improveTranscription, uploadSettings, wrapper } = setup();
    await render(<UploadStorageSection />, { wrapper });
    await screen.findByRole('switch', { name });

    await fireEvent.press(screen.getByRole('switch', { name: 'Upload audio' }));
    await waitFor(() => expect(uploadSettings.get().uploadAudio).toBe(false));
    expect(screen.queryByText('Turn off Upload audio?')).not.toBeOnTheScreen();
    expect(improveTranscription.sets).toEqual([]);
  });

  it('UploadAudioOn_WhenJoinedElsewhere_AsksNothing', async () => {
    const { improveTranscription, uploadSettings, wrapper } = setup(joined, false);
    await render(<UploadStorageSection />, { wrapper });
    await waitFor(() => expect(screen.getByRole('switch', { name })).toBeChecked());

    await fireEvent.press(screen.getByRole('switch', { name: 'Upload audio' }));
    await waitFor(() => expect(uploadSettings.get().uploadAudio).toBe(true));
    expect(improveTranscription.sets).toEqual([]);
  });

  it('UploadAudioOff_StateNotYetKnown_ReadsTheServerBeforeDeciding', async () => {
    const { improveTranscription, uploadSettings, wrapper } = setup(joined);
    await render(<UploadStorageSection />, { wrapper });
    // Pressed before the first read has been answered.
    await fireEvent.press(screen.getByRole('switch', { name: 'Upload audio' }));

    expect(await screen.findByText('Turn off Upload audio?')).toBeOnTheScreen();
    expect(uploadSettings.get().uploadAudio).toBe(true);
    expect(improveTranscription.sets).toEqual([]);
  });
});
