import { act, fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import * as Haptics from 'expo-haptics';
import { AppState, Linking, Dimensions, Platform, StyleSheet, View } from 'react-native';
import { createFakeCardPermission } from '../../core/recorder/fakeCardPermission';
import { createFakeLockedSync } from '../../core/lockedSync/fakeLockedSync';
import { createFakeLockedSyncSettings } from '../../core/lockedSync/fakeLockedSyncSettings';
import { createFakeSetupStore } from '../../core/setup/fakeSetupStore';
import { createFakeMicSource } from '../../core/recorder/fakeMicSource';
import { MicPermissionError } from '../../core/recorder/MicSource';
import type { RecorderStatus } from '../../../modules/lock-card';
import { createFakeModelStore } from '../../core/transcribe/fakeTranscribe';
import { createFakeRecordingsRepo } from '../../core/recordings/fakeRecordingsRepo';
import type { LanguageList } from '../../core/languages/list';
import { type } from '../../theme';
import { ToastProvider } from '../../theme/Toast';
import type { Services } from '../../services/Services';
import { ServicesProvider } from '../../services/ServicesProvider';
import { RecordScreen } from './RecordScreen';

const mockBack = jest.fn();
let mockParams: Record<string, string> = {};
// The More button is the header's right side (Stack.Screen options), so the stand-in renders it in place.
jest.mock('expo-router', () => ({
  useRouter: () => ({ back: mockBack }),
  useLocalSearchParams: () => mockParams,
  Stack: {
    Screen: ({ options }: { options?: { headerRight?: () => React.ReactNode } }) =>
      options?.headerRight?.() ?? null,
  },
}));

const platform = (os: 'android' | 'ios') =>
  Object.defineProperty(Platform, 'OS', { configurable: true, get: () => os });

const status = (over: Partial<RecorderStatus> = {}): RecorderStatus => ({
  phase: 'recording',
  id: 'rec-1',
  elapsedMs: 0,
  meteringDb: -30,
  bookmarkCount: 0,
  ...over,
});

async function setup(
  cardsEnabled = true,
  locked: { on?: boolean; supported?: boolean } = {},
  setupStore = createFakeSetupStore(),
  extra: Partial<Services> = {},
) {
  const mic = (extra.mic as ReturnType<typeof createFakeMicSource>) ?? createFakeMicSource();
  const cardPermission =
    (extra.cardPermission as ReturnType<typeof createFakeCardPermission>) ??
    createFakeCardPermission(cardsEnabled);
  const lockedSync = createFakeLockedSync();
  lockedSync.setContinuedSupported(locked.supported ?? true);
  const lockedSyncSettings = createFakeLockedSyncSettings({
    transcribeWhileLocked: locked.on ?? true,
  });
  await render(
    <ServicesProvider
      overrides={{
        mic,
        cardPermission,
        lockedSync,
        lockedSyncSettings,
        setup: setupStore,
        ...extra,
      }}
    >
      <ToastProvider>
        <RecordScreen />
      </ToastProvider>
    </ServicesProvider>,
  );
  return { mic, cardPermission, lockedSyncSettings, setupStore };
}

// Taps Record and lets the native recorder say it is recording.
async function startRecording(mic: ReturnType<typeof createFakeMicSource>, over = {}) {
  await fireEvent.press(screen.getByLabelText('Record'));
  await act(async () => mic.setStatus(status(over)));
}

describe('record', () => {
  beforeEach(() => {
    mockBack.mockClear();
    mockParams = {};
  });

  it('Record starts the recorder and the screen follows its status', async () => {
    const { mic } = await setup();
    expect(screen.getByText('READY')).toBeOnTheScreen();

    await startRecording(mic, { elapsedMs: 41_000 });

    expect(mic.calls).toContain('start');
    expect(screen.getByText('RECORDING')).toBeOnTheScreen();
    expect(screen.getByText('00:41')).toBeOnTheScreen();
  });

  it('the clock and the meter come from polling the recorder status', async () => {
    jest.useFakeTimers();
    try {
      const { mic } = await setup();
      await startRecording(mic);
      jest.spyOn(mic, 'status').mockReturnValue(status({ elapsedMs: 65_000 }));
      await act(async () => {
        jest.advanceTimersByTime(250);
      });
      expect(screen.getByText('01:05')).toBeOnTheScreen();
    } finally {
      jest.useRealTimers();
    }
  });

  it('start failing shows the start error and stays on READY', async () => {
    const { mic } = await setup();
    mic.failNext('start', new Error('mic busy'));

    await fireEvent.press(screen.getByLabelText('Record'));

    expect(await screen.findByText(/Recording could not start. mic busy/)).toBeOnTheScreen();
    expect(screen.getByText('READY')).toBeOnTheScreen();
  });

  it('mic denied shows the permission message with Open settings', async () => {
    const openSettings = jest.spyOn(Linking, 'openSettings').mockResolvedValue(undefined);
    const { mic } = await setup();
    mic.failNext('start', new MicPermissionError(false));

    await fireEvent.press(screen.getByLabelText('Record'));

    expect(await screen.findByTestId('record-permission-denied')).toBeOnTheScreen();
    expect(screen.getByText(/needs the microphone/)).toBeOnTheScreen();
    await fireEvent.press(screen.getByText('Open settings'));
    expect(openSettings).toHaveBeenCalled();
    openSettings.mockRestore();
  });

  it('asks for notifications once, at the first Record, after the mic', async () => {
    const { mic, cardPermission } = await setup();
    await startRecording(mic);
    expect(cardPermission.askOnceCalls).toBe(1);
    expect(mic.calls.indexOf('start')).toBeGreaterThanOrEqual(0);
  });

  it('does not ask for notifications when the mic start fails', async () => {
    const { mic, cardPermission } = await setup();
    mic.failNext('start', new MicPermissionError(true));
    await fireEvent.press(screen.getByLabelText('Record'));
    await screen.findByTestId('record-permission-denied');
    expect(cardPermission.askOnceCalls).toBe(0);
  });

  it('Pause and Resume go to the recorder and follow its status', async () => {
    const { mic } = await setup();
    await startRecording(mic);

    await fireEvent.press(screen.getByLabelText('Pause'));
    expect(mic.calls).toContain('pause');
    await act(async () => mic.setStatus(status({ phase: 'paused', elapsedMs: 5000 })));
    expect(screen.getByText('PAUSED')).toBeOnTheScreen();
    expect(screen.getByText('00:05')).toBeOnTheScreen();

    await fireEvent.press(screen.getByLabelText('Resume'));
    expect(mic.calls).toContain('resume');
    await act(async () => mic.setStatus(status()));
    expect(screen.getByText('RECORDING')).toBeOnTheScreen();
  });

  it('pause and resume failing show their errors', async () => {
    const { mic } = await setup();
    await startRecording(mic);
    mic.failNext('pause', new Error('no pause'));
    await fireEvent.press(screen.getByLabelText('Pause'));
    expect(await screen.findByText(/Recording could not pause. no pause/)).toBeOnTheScreen();

    await act(async () => mic.setStatus(status({ phase: 'paused' })));
    mic.failNext('resume', new Error('no resume'));
    await fireEvent.press(screen.getByLabelText('Resume'));
    expect(await screen.findByText(/Recording could not resume. no resume/)).toBeOnTheScreen();
  });

  it('Stop saves through the recorder and goes back', async () => {
    const { mic } = await setup();
    await startRecording(mic);

    await fireEvent.press(screen.getByLabelText('Stop'));

    await waitFor(() => expect(mockBack).toHaveBeenCalledTimes(1));
    expect(mic.calls).toContain('stop');
  });

  it('a failed Stop says the audio is kept and stays on the screen', async () => {
    const { mic } = await setup();
    await startRecording(mic);
    mic.failNext('stop', new Error('disk full'));

    await fireEvent.press(screen.getByLabelText('Stop'));

    expect(
      await screen.findByText(
        /Recording could not be saved. The audio so far is kept on this phone. disk full/,
      ),
    ).toBeOnTheScreen();
    expect(mockBack).not.toHaveBeenCalled();
    expect(screen.getByText('RECORDING')).toBeOnTheScreen();
  });

  it('a Stop from the lock screen (status goes idle) leaves the screen', async () => {
    const { mic } = await setup();
    await startRecording(mic);

    await act(async () => mic.setStatus(status({ phase: 'idle', id: null, meteringDb: null })));

    expect(mockBack).toHaveBeenCalledTimes(1);
  });

  it('an idle status before any recording does not leave the screen', async () => {
    const { mic } = await setup();
    await act(async () => mic.setStatus(status({ phase: 'idle', id: null })));
    expect(mockBack).not.toHaveBeenCalled();
  });

  it('Bookmark calls the recorder, shows Bookmarked and the count', async () => {
    const { mic } = await setup();
    await startRecording(mic);
    expect(screen.queryByTestId('record-bookmark-count')).toBeNull();
    // The count's space is reserved: the empty slot is there, but hidden from accessibility.
    expect(screen.queryByText('1')).toBeNull();
    expect(screen.getByText('1', { includeHiddenElements: true })).toBeOnTheScreen();
    expect(screen.queryByLabelText('Title')).toBeNull();

    await fireEvent.press(screen.getByLabelText('Bookmark'));
    await act(async () => mic.setStatus(status({ bookmarkCount: 2 })));

    expect(mic.calls).toContain('bookmark');
    expect(screen.getByText('Bookmarked')).toBeOnTheScreen();
    expect(screen.getByTestId('record-bookmark-count')).toHaveTextContent(/2$/);
  });

  it('a failing Bookmark shows its error', async () => {
    const { mic } = await setup();
    await startRecording(mic);
    mic.failNext('bookmark', new Error('full'));
    await fireEvent.press(screen.getByLabelText('Bookmark'));
    expect(await screen.findByText(/The bookmark could not be saved. full/)).toBeOnTheScreen();
  });

  it('More, Name this recording, then typing sets the title', async () => {
    const { mic } = await setup();
    await startRecording(mic);
    expect(screen.queryByLabelText('Recording title')).toBeNull();

    await fireEvent.press(screen.getByLabelText('More'));
    await fireEvent.press(screen.getByLabelText('Name this recording'));
    await fireEvent.changeText(screen.getByLabelText('Recording title'), 'Standup');

    expect(mic.titles).toEqual(['Standup']);
  });

  it('shows the banner when notifications are off, and Turn on opens settings', async () => {
    platform('android');
    const { mic, cardPermission } = await setup(false);
    await startRecording(mic);

    expect(await screen.findByText('Notifications off')).toBeOnTheScreen();
    expect(screen.getByText(/no Stop when locked/)).toBeOnTheScreen();
    await fireEvent.press(screen.getByText('Turn on'));
    expect(cardPermission.openSettingsCalls).toBe(1);
    expect(screen.getByText('RECORDING')).toBeOnTheScreen();
  });

  it('shows the banner before Record when notifications were refused', async () => {
    platform('android');
    await setup(false);
    expect(await screen.findByText('Notifications off')).toBeOnTheScreen();
    expect(screen.getByText('READY')).toBeOnTheScreen();
  });

  it('shows no banner before Record when notifications were never asked for, and asks at Record', async () => {
    platform('android');
    const cardPermission = createFakeCardPermission(false, true);
    const { mic } = await setup(false, {}, createFakeSetupStore(), { cardPermission });
    expect(screen.queryByTestId('record-cards-off')).toBeNull();
    await startRecording(mic);
    expect(await screen.findByText('Notifications off')).toBeOnTheScreen();
    expect(cardPermission.askOnceCalls).toBe(1);
  });

  it('the banner goes when the person turns notifications on and comes back', async () => {
    platform('android');
    let change: (state: string) => void = () => undefined;
    jest.spyOn(AppState, 'addEventListener').mockImplementation((_, handler) => {
      change = handler as (state: string) => void;
      return { remove: () => undefined };
    });
    const { cardPermission } = await setup(false);
    await screen.findByText('Notifications off');
    cardPermission.setEnabled(true);
    await act(async () => change('active'));
    await waitFor(() => expect(screen.queryByTestId('record-cards-off')).toBeNull());
  });

  it('on iPhone the banner says Live Activities', async () => {
    platform('ios');
    const { mic } = await setup(false);
    await startRecording(mic);
    expect(await screen.findByText('Live Activities off')).toBeOnTheScreen();
  });

  it('shows no banner when notifications are on', async () => {
    const { mic } = await setup(true);
    await startRecording(mic);
    await waitFor(() => expect(screen.getByText('RECORDING')).toBeOnTheScreen());
    expect(screen.queryByTestId('record-cards-off')).toBeNull();
  });

  it('with locked sync on and supported, one note says it carries on by itself', async () => {
    await setup(true, { on: true, supported: true });
    expect(
      screen.getByText(
        'Lock the phone if you like. After Stop it transcribes and uploads by itself.',
      ),
    ).toBeOnTheScreen();
    expect(screen.queryByText('Transcribing starts when you stop.')).toBeNull();
  });

  it('with locked sync off, says what the lock screen can do and keeps the transcribing line', async () => {
    await setup(true, { on: false });
    expect(
      screen.getByText('Lock the phone if you like. Stop works from the lock screen.'),
    ).toBeOnTheScreen();
    expect(screen.getByText('Transcribing starts when you stop.')).toBeOnTheScreen();
  });

  it('on an iPhone where locked sync is on and supported, shows the one note', async () => {
    platform('ios');
    try {
      await setup(true, { on: true, supported: true });
      expect(
        screen.getByText(
          'Lock the phone if you like. After Stop it transcribes and uploads by itself.',
        ),
      ).toBeOnTheScreen();
    } finally {
      platform('android');
    }
  });

  it('follows the setting when it changes or loads after the screen opened', async () => {
    const { lockedSyncSettings } = await setup(true, { on: false });
    expect(screen.getByText('Transcribing starts when you stop.')).toBeOnTheScreen();
    await act(async () => lockedSyncSettings.set({ transcribeWhileLocked: true }));
    expect(
      screen.getByText(
        'Lock the phone if you like. After Stop it transcribes and uploads by itself.',
      ),
    ).toBeOnTheScreen();
    expect(screen.queryByText('Transcribing starts when you stop.')).toBeNull();
    await act(async () => lockedSyncSettings.set({ transcribeWhileLocked: false }));
    expect(screen.getByText('Transcribing starts when you stop.')).toBeOnTheScreen();
  });

  it('on an iPhone that cannot continue the work, keeps the two lines', async () => {
    platform('ios');
    try {
      await setup(true, { on: true, supported: false });
      expect(screen.getByText('Transcribing starts when you stop.')).toBeOnTheScreen();
    } finally {
      platform('android');
    }
  });

  it('start and stop play the medium haptic', async () => {
    jest.mocked(Haptics.impactAsync).mockClear();
    const { mic } = await setup();
    await fireEvent.press(screen.getByLabelText('Record'));
    expect(Haptics.impactAsync).toHaveBeenLastCalledWith(Haptics.ImpactFeedbackStyle.Medium);
    await act(async () => mic.setStatus(status()));
    jest.mocked(Haptics.impactAsync).mockClear();
    await fireEvent.press(screen.getByLabelText('Stop'));
    expect(Haptics.impactAsync).toHaveBeenCalledWith(Haptics.ImpactFeedbackStyle.Medium);
  });

  it('pause, resume and bookmark play the light haptic', async () => {
    const { mic } = await setup();
    await startRecording(mic);
    for (const label of ['Pause', 'Bookmark']) {
      jest.mocked(Haptics.impactAsync).mockClear();
      await fireEvent.press(screen.getByLabelText(label));
      expect(Haptics.impactAsync).toHaveBeenCalledWith(Haptics.ImpactFeedbackStyle.Light);
    }
    await act(async () => mic.setStatus(status({ phase: 'paused' })));
    jest.mocked(Haptics.impactAsync).mockClear();
    await fireEvent.press(screen.getByLabelText('Resume'));
    expect(Haptics.impactAsync).toHaveBeenCalledWith(Haptics.ImpactFeedbackStyle.Light);
  });

  it('the timer is the display token', async () => {
    await setup();
    const style = StyleSheet.flatten(screen.getByTestId('record-clock').props.style);
    expect(style).toMatchObject({
      fontSize: type.display.fontSize,
      fontFamily: type.display.fontFamily,
    });
  });

  it('the menu opens in the shared sheet', async () => {
    const { mic } = await setup();
    await startRecording(mic);
    expect(screen.queryByLabelText('Name this recording')).toBeNull();
    await fireEvent.press(screen.getByLabelText('More'));
    expect(screen.getByLabelText('Name this recording')).toBeOnTheScreen();
    expect(screen.getByLabelText('Name this recording').props.accessibilityRole).toBe('button');
  });

  describe('a test recording (/record?test=1)', () => {
    beforeEach(() => {
      mockParams = { test: '1' };
    });

    it('TestRecordingShowsItsLimitAndTitlesTheRecording', async () => {
      const { mic } = await setup();
      await startRecording(mic);
      expect(screen.getByText('Test · stops at 0:30')).toBeOnTheScreen();
      expect(mic.titles).toEqual(['Test recording']);
    });

    it('TestRecordingStopsItselfAt30Seconds', async () => {
      const { mic } = await setup();
      await startRecording(mic, { elapsedMs: 12_000 });
      expect(mic.calls).not.toContain('stop');
      await act(async () => mic.setStatus(status({ elapsedMs: 30_000 })));
      await waitFor(() => expect(mic.calls.filter((c) => c === 'stop')).toHaveLength(1));
      await waitFor(() => expect(mockBack).toHaveBeenCalledTimes(1));
    });

    it('TestRecordingIsTitledAndRemembered', async () => {
      const { mic, setupStore } = await setup();
      await startRecording(mic);
      await fireEvent.press(screen.getByLabelText('Stop'));
      await waitFor(() => expect(mockBack).toHaveBeenCalledTimes(1));
      expect(mic.titles).toContain('Test recording');
      expect(setupStore.get().testRecordingId).toBe('fake-mic-1');
    });

    it('ATestNeverStopsARecordingItDidNotStart', async () => {
      const { mic, setupStore } = await setup();
      await act(async () => mic.setStatus(status({ elapsedMs: 45_000 })));
      await act(async () => mic.setStatus(status({ elapsedMs: 60_000 })));
      await act(async () => new Promise((r) => setTimeout(r, 500)));
      expect(mic.calls).not.toContain('stop');
      expect(mic.titles).toEqual([]);
      expect(setupStore.get().testRecordingId).toBeNull();
      expect(screen.queryByText('Test · stops at 0:30')).toBeNull();
    });

    it('a stop before 30 seconds works as usual', async () => {
      const { mic } = await setup();
      await startRecording(mic, { elapsedMs: 5_000 });
      await fireEvent.press(screen.getByLabelText('Stop'));
      await waitFor(() => expect(mockBack).toHaveBeenCalledTimes(1));
      expect(mic.calls.filter((c) => c === 'stop')).toHaveLength(1);
    });
  });

  it('a normal recording shows no test line and remembers nothing', async () => {
    const { mic, setupStore } = await setup();
    expect(screen.queryByText('Test · stops at 0:30')).toBeNull();
    await startRecording(mic, { elapsedMs: 31_000 });
    expect(mic.calls).not.toContain('stop');
    expect(mic.titles).toEqual([]);
    expect(setupStore.get().testRecordingId).toBeNull();
  });
});

describe('record: languages', () => {
  // The source chip is 600 dp from the top of the window; layout does not exist in jest.
  const CHIP_TOP = 600;
  beforeEach(() => {
    jest
      .spyOn(View.prototype as unknown as { measureInWindow: () => void }, 'measureInWindow')
      .mockImplementation(function (this: unknown, ...args: unknown[]) {
        (args[0] as (x: number, y: number, w: number, h: number) => void)(0, CHIP_TOP, 200, 36);
      });
  });
  afterEach(() => jest.restoreAllMocks());

  const list = (on: string[], codes = ['en', 'th', 'ja']): LanguageList =>
    codes.map((code) => ({ code, on: on.includes(code) }));

  async function withLanguages(
    on: string[],
    over: {
      codes?: string[];
      model?: string;
      mics?: number;
      models?: ReturnType<typeof createFakeModelStore>;
    } = {},
  ) {
    const models = over.models ?? createFakeModelStore();
    await models.setLanguages(list(on, over.codes));
    if (over.model) await models.select(over.model);
    const repo = createFakeRecordingsRepo();
    for (let i = 0; i < (over.mics ?? 0); i++) {
      await repo.add({
        sourceKind: 'mic',
        sourceName: 'Phone mic',
        externalId: `m${i}`,
        title: 'Recording',
        recordedAt: '2026-12-06T10:00:00+07:00',
        durationMs: 1000,
        audioUri: `file:///m${i}.m4a`,
        mimeType: 'audio/mp4',
      });
    }
    const mic = createFakeMicSource();
    mic.defaultSpans = [{ fromMs: 0, codes: on }];
    return setup(true, {}, createFakeSetupStore(), { models, repo, mic });
  }

  const chip = (code: string) => screen.getByTestId(`record-languages-${code}`);
  const checked = (code: string) => chip(code).props.accessibilityState?.checked;
  const toastLine = (text: string) => screen.getByText(text);

  beforeEach(() => {
    mockBack.mockClear();
    mockParams = {};
  });

  it('shows the list with the defaults ticked before and while recording', async () => {
    const { mic } = await withLanguages(['en', 'th']);
    expect(screen.getByText('LANGUAGES')).toBeOnTheScreen();
    expect(checked('en')).toBe(true);
    expect(checked('th')).toBe(true);
    expect(checked('ja')).toBe(false);
    expect(await screen.findByText('Tap to change them for this recording.')).toBeOnTheScreen();
    expect(screen.queryByText(/Lock the phone if you like/)).toBeNull();

    await startRecording(mic);

    expect(screen.getByText('LANGUAGES')).toBeOnTheScreen();
    expect(checked('en')).toBe(true);
    expect(checked('th')).toBe(true);
    expect(checked('ja')).toBe(false);
    expect(screen.getByText('Tap to change. It applies from now on.')).toBeOnTheScreen();
  });

  it('a pick before Record is for this recording: no toast, no change to the list, first span from 0:00', async () => {
    const models = createFakeModelStore();
    await models.setLanguages(list(['en', 'th']));
    const { mic } = await withLanguages(['en', 'th'], { models });
    const setList = jest.spyOn(models, 'setLanguages');
    await fireEvent.press(chip('th'));
    await fireEvent.press(chip('ja'));
    expect(checked('th')).toBe(false);
    expect(checked('ja')).toBe(true);
    expect(mic.calls).not.toContain('setLanguages');
    expect(screen.queryByTestId('toast')).toBeNull();

    await startRecording(mic, { elapsedMs: 800 });

    expect(mic.languages()).toEqual([{ fromMs: 0, codes: ['en', 'ja'] }]);
    expect(checked('th')).toBe(false);
    expect(checked('ja')).toBe(true);
    expect(screen.queryByTestId('record-languages-from')).toBeNull();
    expect((await mic.stop()).languages).toEqual([{ fromMs: 0, codes: ['en', 'ja'] }]);
    expect(setList).not.toHaveBeenCalled();
    expect(models.languages()).toEqual(list(['en', 'th']));
  });

  it('a pick before Record that a failed start did not use stays on the chip', async () => {
    const { mic } = await withLanguages(['en', 'th']);
    mic.failNext('start', new Error('busy'));
    await fireEvent.press(chip('ja'));
    await fireEvent.press(screen.getByLabelText('Record'));
    await screen.findByText(/Recording could not start/);
    expect(checked('ja')).toBe(true);
  });

  it('with no languages set up, the notes stay and no chips show before Record', async () => {
    await withLanguages([], { codes: [] });
    expect(screen.queryByText('LANGUAGES')).toBeNull();
    expect(screen.getByText(/Lock the phone if you like/)).toBeOnTheScreen();
  });

  it('a tap at 12:47 sets the languages, toasts with Undo and shows the from line', async () => {
    const { mic } = await withLanguages(['en', 'th']);
    await startRecording(mic, { elapsedMs: 767_000 });

    await fireEvent.press(chip('th'));

    expect(mic.languages()).toEqual([
      { fromMs: 0, codes: ['en', 'th'] },
      { fromMs: 767_000, codes: ['en'] },
    ]);
    expect(await screen.findByText('Thai off from 12:47')).toBeOnTheScreen();
    expect(toastLine('The part before keeps English and Thai')).toBeOnTheScreen();
    expect(screen.getByTestId('record-languages-from')).toHaveTextContent(
      'English only from 12:47',
    );
    expect(screen.queryByText('Tap to change. It applies from now on.')).toBeNull();
  });

  it('Undo brings back both the languages and the line', async () => {
    const { mic } = await withLanguages(['en', 'th']);
    const set = jest.spyOn(mic, 'setLanguages');
    await startRecording(mic, { elapsedMs: 767_000 });
    await fireEvent.press(chip('th'));
    expect(set).toHaveBeenCalledWith(['en']);

    await fireEvent.press(await screen.findByLabelText('Undo'));

    expect(set).toHaveBeenLastCalledWith(['en', 'th']);
    expect(mic.languages()).toEqual([{ fromMs: 0, codes: ['en', 'th'] }]);
    expect(screen.queryByTestId('record-languages-from')).toBeNull();
    expect(checked('th')).toBe(true);
  });

  it('the toast sits above the source chip, and Pause, Stop and Bookmark can be pressed under it', async () => {
    const { mic } = await withLanguages(['en', 'th']);
    await startRecording(mic, { elapsedMs: 767_000 });
    await fireEvent.press(chip('th'));
    await screen.findByText('Thai off from 12:47');

    const { height } = Dimensions.get('window');
    const layer = screen.getByTestId('toast').parent!;
    expect(StyleSheet.flatten(layer.props.style).paddingBottom).toBeGreaterThan(height - CHIP_TOP);
    await fireEvent.press(screen.getByLabelText('Bookmark'));
    await fireEvent.press(screen.getByLabelText('Pause'));
    await fireEvent.press(screen.getByLabelText('Stop'));
    expect(mic.calls).toEqual(expect.arrayContaining(['bookmark', 'pause', 'stop']));
  });

  it('a tap in the first 10 s says only what changed', async () => {
    const { mic } = await withLanguages(['en', 'th']);
    await startRecording(mic, { elapsedMs: 5_000 });
    await fireEvent.press(chip('th'));
    expect(await screen.findByText('Thai off')).toBeOnTheScreen();
    expect(screen.queryByText(/The part before/)).toBeNull();
    expect(screen.queryByTestId('record-languages-from')).toBeNull();
  });

  it('a second tap 5 s after one at 12:47 joins its span and names the part before it', async () => {
    const { mic } = await withLanguages(['en', 'th']);
    await startRecording(mic, { elapsedMs: 767_000 });
    await fireEvent.press(chip('th'));
    await screen.findByText('Thai off from 12:47');
    await act(async () => mic.setStatus(status({ elapsedMs: 772_000 })));
    await fireEvent.press(chip('ja'));
    expect(await screen.findByText('Japanese on from 12:47')).toBeOnTheScreen();
    expect(screen.getByText('The part before keeps English and Thai')).toBeOnTheScreen();
  });

  it('turning it back on within 10 s says only what changed', async () => {
    const { mic } = await withLanguages(['en', 'th']);
    await startRecording(mic, { elapsedMs: 767_000 });
    await fireEvent.press(chip('th'));
    await screen.findByText('Thai off from 12:47');
    await act(async () => mic.setStatus(status({ elapsedMs: 770_000 })));
    await fireEvent.press(chip('th'));
    expect(await screen.findByText('Thai on')).toBeOnTheScreen();
    expect(screen.queryByText(/The part before/)).toBeNull();
  });

  it('everything off while paused reads Any language', async () => {
    const { mic } = await withLanguages(['en']);
    await startRecording(mic, { phase: 'paused', elapsedMs: 1_110_000 });

    await fireEvent.press(chip('en'));
    await screen.findByText('English off from 18:30');

    expect(screen.getByTestId('record-languages-from')).toHaveTextContent(
      'Any language from 18:30: each phrase is detected',
    );
    expect(checked('en')).toBe(false);
  });

  it('a change undone within 10 s leaves no line', async () => {
    const { mic } = await withLanguages(['en', 'th']);
    await startRecording(mic, { elapsedMs: 767_000 });
    await fireEvent.press(chip('th'));
    await act(async () => mic.setStatus(status({ elapsedMs: 770_000 })));

    await fireEvent.press(await screen.findByLabelText('Undo'));

    expect(screen.queryByTestId('record-languages-from')).toBeNull();
  });

  it('the note is gone on the fourth recording', async () => {
    const { mic } = await withLanguages(['en', 'th'], { mics: 3 });
    await waitFor(() =>
      expect(screen.queryByText('Tap to change them for this recording.')).toBeNull(),
    );
    await startRecording(mic);
    expect(screen.getByText('LANGUAGES')).toBeOnTheScreen();
    expect(screen.queryByText('Tap to change. It applies from now on.')).toBeNull();
  });

  it('an empty list shows no heading', async () => {
    const { mic } = await withLanguages([], { codes: [] });
    await startRecording(mic);
    expect(screen.queryByText('LANGUAGES')).toBeNull();
    expect(screen.getByText(/Lock the phone if you like/)).toBeOnTheScreen();
  });

  it('the Thai model shows one chip that cannot be pressed, and its note', async () => {
    const { mic } = await withLanguages(['en', 'th'], { model: 'gigaspeech2-thai' });
    await startRecording(mic);

    expect(screen.getByLabelText(/Thai, /)).toBeOnTheScreen();
    expect(screen.queryByTestId('record-languages-th')).toBeNull();
    expect(screen.getByText('This model writes everything as Thai.')).toBeOnTheScreen();
  });

  it('Parakeet says which listed language it does not know', async () => {
    const { mic } = await withLanguages(['en', 'de'], {
      codes: ['en', 'de', 'th'],
      model: 'parakeet-tdt-0.6b-int8',
    });
    await startRecording(mic);
    expect(screen.getByText("Parakeet doesn't know Thai.")).toBeOnTheScreen();
  });

  it('stop, then start again: the defaults are back', async () => {
    const { mic } = await withLanguages(['en', 'th']);
    await startRecording(mic, { elapsedMs: 767_000 });
    await fireEvent.press(chip('th'));
    await fireEvent.press(screen.getByLabelText('Stop'));
    await act(async () => mic.setStatus(status({ phase: 'idle', id: null })));

    await fireEvent.press(screen.getByLabelText('Record'));
    await act(async () => mic.setStatus(status()));

    expect(mic.languages()).toEqual([{ fromMs: 0, codes: ['en', 'th'] }]);
    expect(checked('th')).toBe(true);
    expect(screen.queryByTestId('record-languages-from')).toBeNull();
  });

  it('a recording started elsewhere and opened here shows its languages', async () => {
    const models = createFakeModelStore();
    await models.setLanguages(list(['en', 'th']));
    const mic = createFakeMicSource();
    await mic.start();
    mic.setLanguages(['en']);
    mic.setStatus(status({ elapsedMs: 600_000 }));
    mic.setLanguages(['en']);
    await render(
      <ServicesProvider overrides={{ mic, models, cardPermission: createFakeCardPermission() }}>
        <ToastProvider>
          <RecordScreen />
        </ToastProvider>
      </ServicesProvider>,
    );
    expect(checked('en')).toBe(true);
    expect(checked('th')).toBe(false);
  });

  it('the test recording shows the chips too', async () => {
    mockParams = { test: '1' };
    const { mic } = await withLanguages(['en', 'th']);
    await startRecording(mic);
    expect(screen.getByText('LANGUAGES')).toBeOnTheScreen();
  });
});
