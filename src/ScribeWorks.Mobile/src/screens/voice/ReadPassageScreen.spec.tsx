import { act, fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import * as Haptics from 'expo-haptics';
import { Linking } from 'react-native';
import { createFakeMicSource } from '../../core/recorder/fakeMicSource';
import { ApiFailure } from '../../core/upload/RecordingsApi';
import { createFakeVoiceProfileApi } from '../../core/voice/fakeVoiceProfileApi';
import type { ChunkResult } from '../../core/voice/types';
import { ServicesProvider } from '../../services/ServicesProvider';
import type { ChunkRecorder } from './read/chunkRecorder';
import { ReadPassageScreen } from './ReadPassageScreen';

const mockBack = jest.fn();
jest.mock('expo-router', () => ({ useRouter: () => ({ back: mockBack }) }));

let mockRecorder: jest.Mocked<ChunkRecorder>;
jest.mock('./read/chunkRecorder', () => ({ useChunkRecorder: () => mockRecorder }));

const accepted = (step: number, total: number, ready = false): ChunkResult => ({
  step,
  accepted: true,
  reason: null,
  reasonLabel: null,
  speechMs: 10_000,
  totalSpeechMs: total,
  neededMs: 30_000,
  minimumMs: 20_000,
  ready,
});

const rejected: ChunkResult = {
  step: 2,
  accepted: false,
  reason: 'too_noisy',
  reasonLabel: 'Too noisy — find a quieter place.',
  speechMs: 0,
  totalSpeechMs: 10_000,
  neededMs: 30_000,
  minimumMs: 20_000,
  ready: false,
};

function setup(consentId: string | null = 'consent-1') {
  let clips = 0;
  mockRecorder = {
    permission: jest.fn(async () => ({ granted: true })),
    start: jest.fn(async () => undefined),
    stop: jest.fn(async () => `file:///cache/clip-${++clips}.m4a`),
    level: jest.fn(() => 0.5),
    // Past the part's limit, so the next tick sends it.
    elapsedMs: jest.fn(() => 12_000),
    discard: jest.fn(async () => undefined),
    deleteFile: jest.fn(),
  };
  const voiceProfile = createFakeVoiceProfileApi();
  const mic = createFakeMicSource();
  const calls: string[] = [];
  const syncVoicePrint = jest.fn(async () => {
    calls.push('sync');
  });
  const chunk = jest.spyOn(voiceProfile, 'chunk');
  jest.spyOn(voiceProfile, 'test');
  const create = jest.spyOn(voiceProfile, 'create');
  create.mockImplementation(async () => {
    calls.push('create');
    return structuredClone(voiceProfile.pageResult);
  });
  return {
    voiceProfile,
    mic,
    chunk,
    create,
    calls,
    syncVoicePrint,
    mount: async () => {
      await render(
        <ServicesProvider overrides={{ voiceProfile, mic, syncVoicePrint }}>
          <ReadPassageScreen consentId={consentId ?? undefined} />
        </ServicesProvider>,
      );
      if (consentId) await screen.findByTestId('read-record');
    },
  };
}

// Starts the current part; the recorder is already past its limit, so a tick later it has been sent.
async function readPart(sent: jest.SpyInstance, before: number) {
  await fireEvent.press(await screen.findByTestId('read-record'));
  await waitFor(() => expect(sent.mock.calls.length).toBe(before + 1));
}

function queue(t: ReturnType<typeof setup>, ...results: ChunkResult[]) {
  const rest = [...results];
  t.chunk.mockImplementation(async () =>
    structuredClone(rest.shift() ?? results[results.length - 1]),
  );
}

async function readAllThree(t: ReturnType<typeof setup>) {
  await readPart(t.chunk, 0);
  await screen.findByText('Part 2 of 3 · read at your normal pace');
  await readPart(t.chunk, 1);
  await screen.findByText('Part 3 of 3 · read at your normal pace');
  await readPart(t.chunk, 2);
}

beforeEach(() => {
  mockBack.mockClear();
});

describe('ReadPassageScreen', () => {
  it('starting a part plays the medium haptic', async () => {
    const t = setup();
    queue(t, accepted(1, 10_000));
    await t.mount();
    jest.mocked(Haptics.impactAsync).mockClear();

    await fireEvent.press(await screen.findByTestId('read-record'));

    expect(Haptics.impactAsync).toHaveBeenCalledWith(Haptics.ImpactFeedbackStyle.Medium);
    await waitFor(() => expect(t.chunk).toHaveBeenCalledTimes(1));
  });

  it('three accepted parts create the profile, sync and show P4', async () => {
    const t = setup();
    queue(t, accepted(1, 10_000), accepted(2, 20_000), accepted(3, 30_000, true));
    await t.mount();

    await readAllThree(t);

    expect(await screen.findByText('Voice profile ready')).toBeTruthy();
    expect(
      screen.getByText(/labelled You in your recordings on scribe\.example\.com/),
    ).toBeTruthy();
    expect(screen.getByText('Test it: say something')).toBeTruthy();
    expect(t.chunk.mock.calls.map((c) => [c[0], c[1], c[3]])).toEqual([
      ['consent-1', 1, 'audio/m4a'],
      ['consent-1', 2, 'audio/m4a'],
      ['consent-1', 3, 'audio/m4a'],
    ]);
    expect(t.calls).toEqual(['create', 'sync']);
  });

  it('calls create after part 3 even when ready is false', async () => {
    const t = setup();
    queue(t, accepted(1, 5_000), accepted(2, 10_000), accepted(3, 15_000, false));
    await t.mount();

    await readAllThree(t);

    await waitFor(() => expect(t.create).toHaveBeenCalledWith('consent-1'));
  });

  it('the bar follows totalSpeechMs', async () => {
    const t = setup();
    queue(t, accepted(1, 9_400));
    await t.mount();

    await readPart(t.chunk, 0);

    expect((await screen.findByTestId('read-bar-label')).props.children.join('')).toBe('9 of 30 s');
    expect(screen.getByTestId('read-bar-fill').props.style).toEqual(
      expect.arrayContaining([expect.objectContaining({ width: `${(9_400 / 30_000) * 100}%` })]),
    );
    expect(screen.getByTestId('read-bar-mark').props.style).toEqual(
      expect.arrayContaining([expect.objectContaining({ left: `${(20_000 / 30_000) * 100}%` })]),
    );
  });

  it('a rejected part shows its reasonLabel and reads the same step again', async () => {
    const t = setup();
    queue(t, accepted(1, 10_000), rejected, accepted(2, 20_000));
    await t.mount();
    await readPart(t.chunk, 0);
    await screen.findByText('Part 2 of 3 · read at your normal pace');

    await readPart(t.chunk, 1);

    expect(await screen.findByText("Part 2 wasn't kept")).toBeTruthy();
    expect(screen.getByText('Too noisy — find a quieter place.')).toBeTruthy();
    expect(screen.getByText('Read part 2 again')).toBeTruthy();
    expect(screen.getByText('Part 2 of 3 · read at your normal pace')).toBeTruthy();

    await readPart(t.chunk, 2);
    expect(t.chunk.mock.calls[2][1]).toBe(2);
  });

  it('deletes the temp file after a send, a failed send and a close mid-part', async () => {
    const t = setup();
    queue(t, accepted(1, 10_000), accepted(2, 20_000));
    await t.mount();

    await readPart(t.chunk, 0);
    await waitFor(() =>
      expect(mockRecorder.deleteFile).toHaveBeenLastCalledWith('file:///cache/clip-1.m4a'),
    );

    t.chunk.mockClear();
    t.chunk.mockRejectedValueOnce(new ApiFailure('offline'));
    await readPart(t.chunk, 0);
    await waitFor(() =>
      expect(mockRecorder.deleteFile).toHaveBeenLastCalledWith('file:///cache/clip-2.m4a'),
    );

    // Mid-part: the recorder is not past its limit, then ✕.
    mockRecorder.elapsedMs.mockReturnValue(1_000);
    await fireEvent.press(await screen.findByTestId('read-record'));
    await waitFor(() => expect(mockRecorder.start).toHaveBeenCalledTimes(3));
    await fireEvent.press(screen.getByTestId('read-close'));

    await waitFor(() => expect(mockBack).toHaveBeenCalled());
    expect(mockRecorder.discard).toHaveBeenCalled();
  });

  it('offline keeps the step with its line', async () => {
    const t = setup();
    await t.mount();
    t.voiceProfile.failNext('chunk', 'offline');

    await readPart(t.chunk, 0);

    expect(await screen.findByText("Couldn't send part 1. Check your connection.")).toBeTruthy();
    expect(screen.getByText('Read part 1 again')).toBeTruthy();
    expect(screen.getByText('Part 1 of 3 · read at your normal pace')).toBeTruthy();
  });

  it('bad_audio asks to read the part again', async () => {
    const t = setup();
    await t.mount();
    t.voiceProfile.failNext('chunk', { code: 'bad_audio' });

    await readPart(t.chunk, 0);

    expect(
      await screen.findByText("That recording couldn't be read. Read part 1 again."),
    ).toBeTruthy();
  });

  it('not_enough_speech goes back to part 3', async () => {
    const t = setup();
    queue(t, accepted(1, 10_000), accepted(2, 20_000), accepted(3, 25_000));
    t.create.mockRejectedValueOnce(new ApiFailure('client', 400, 'not_enough_speech (400)'));
    await t.mount();

    await readAllThree(t);

    expect(
      await screen.findByText('Not enough speech yet. Read part 3 again a little more slowly.'),
    ).toBeTruthy();
    expect(screen.getByText('Part 3 of 3 · read at your normal pace')).toBeTruthy();
    expect(screen.getByText('Read part 3 again')).toBeTruthy();
  });

  it('consent_unknown offers a way back', async () => {
    const t = setup();
    await t.mount();
    t.voiceProfile.failNext('chunk', { code: 'consent_unknown', status: 404 });

    await readPart(t.chunk, 0);

    expect(
      await screen.findByText('This attempt has expired. Start again from Voice profile.'),
    ).toBeTruthy();
    expect(screen.queryByTestId('read-record')).toBeNull();
    await fireEvent.press(screen.getByTestId('read-problem-action'));
    expect(mockBack).toHaveBeenCalled();
  });

  it('voice_profiles_off says so', async () => {
    const t = setup();
    await t.mount();
    t.voiceProfile.failNext('chunk', { code: 'voice_profiles_off', status: 404 });

    await readPart(t.chunk, 0);

    expect(await screen.findByText('Voice profiles are off on this server.')).toBeTruthy();
  });

  it('a busy native recorder blocks the start', async () => {
    const t = setup();
    await t.mount();
    t.mic.setStatus({
      phase: 'recording',
      id: 'r1',
      elapsedMs: 1,
      meteringDb: -20,
      bookmarkCount: 0,
    });

    await fireEvent.press(screen.getByTestId('read-record'));

    expect(
      await screen.findByText(
        'A recording is running. Stop it before you make your voice profile.',
      ),
    ).toBeTruthy();
    expect(mockRecorder.start).not.toHaveBeenCalled();
  });

  it('a recording starting mid-part discards the part', async () => {
    const t = setup();
    await t.mount();
    mockRecorder.elapsedMs.mockReturnValue(1_000);
    await fireEvent.press(screen.getByTestId('read-record'));
    await waitFor(() => expect(mockRecorder.start).toHaveBeenCalled());

    await act(async () => {
      t.mic.setStatus({
        phase: 'recording',
        id: 'r1',
        elapsedMs: 1,
        meteringDb: -20,
        bookmarkCount: 0,
      });
    });

    expect(
      await screen.findByText(
        'A recording is running. Stop it before you make your voice profile.',
      ),
    ).toBeTruthy();
    expect(mockRecorder.discard).toHaveBeenCalled();
    expect(t.chunk).not.toHaveBeenCalled();
  });

  it('mic denied offers Settings', async () => {
    const open = jest.spyOn(Linking, 'openSettings').mockResolvedValue(undefined);
    const t = setup();
    await t.mount();
    mockRecorder.permission.mockResolvedValue({ granted: false });

    await fireEvent.press(screen.getByTestId('read-record'));

    expect(
      await screen.findByText("ScribeWorks can't use the microphone. Allow it in Settings."),
    ).toBeTruthy();
    await fireEvent.press(screen.getByTestId('read-problem-action'));
    expect(open).toHaveBeenCalled();
    expect(mockRecorder.start).not.toHaveBeenCalled();
  });

  it('without consentId shows only Test it', async () => {
    const t = setup(null);
    await t.mount();

    expect(await screen.findByText('Test it: say something')).toBeTruthy();
    expect(screen.queryByText('Voice profile ready')).toBeNull();
    expect(screen.queryByTestId('read-record')).toBeNull();
    expect(screen.getByTestId('read-passage-screen')).toBeTruthy();
  });

  it('Test it shows the Strong, OK and Weak words', async () => {
    const t = setup(null);
    await t.mount();
    mockRecorder.elapsedMs.mockReturnValue(1_000);
    const cases = [
      ['strong', 'Strong', 'That sounds like you', 'You should be labelled reliably.'],
      [
        'ok',
        'OK',
        'Probably you',
        "If you're missed in recordings, make it again somewhere quieter.",
      ],
      [
        'weak',
        'Weak',
        "Doesn't sound much like your profile",
        'Try again closer to the microphone, or make it again.',
      ],
    ] as const;

    for (const [strength, pill, heading, line] of cases) {
      t.voiceProfile.testResult = { strength, label: `Spoken ${strength}` };
      await fireEvent.press(await screen.findByTestId('test-it-button'));
      await fireEvent.press(await screen.findByText('Stop'));

      expect(await screen.findByText(heading)).toBeTruthy();
      expect(screen.getByText(pill)).toBeTruthy();
      expect(screen.getByText(line)).toBeTruthy();
      expect(screen.getByTestId('test-it-pill').props.accessibilityLabel).toBe(
        `Spoken ${strength}`,
      );
    }
    expect(mockRecorder.deleteFile).toHaveBeenCalledTimes(3);
  });

  it('Close during a Test it recording discards the clip and goes back', async () => {
    const t = setup(null);
    await t.mount();
    mockRecorder.elapsedMs.mockReturnValue(1_000);
    await fireEvent.press(await screen.findByTestId('test-it-button'));
    await screen.findByText('Stop');

    await fireEvent.press(screen.getByTestId('read-close'));

    await waitFor(() => expect(mockBack).toHaveBeenCalled());
    expect(mockRecorder.discard).toHaveBeenCalled();
    expect(t.voiceProfile.test).not.toHaveBeenCalled();
  });

  it('Done during a Test it recording discards the clip and goes back', async () => {
    const t = setup();
    queue(t, accepted(1, 10_000), accepted(2, 20_000), accepted(3, 30_000, true));
    await t.mount();
    await readAllThree(t);
    await screen.findByText('Voice profile ready');
    mockRecorder.elapsedMs.mockReturnValue(1_000);
    await fireEvent.press(screen.getByTestId('test-it-button'));
    await screen.findByText('Stop');
    mockRecorder.discard.mockClear();

    await fireEvent.press(screen.getByTestId('read-finish'));

    await waitFor(() => expect(mockBack).toHaveBeenCalled());
    // Once for the reading clip, once for the Test it clip.
    expect(mockRecorder.discard).toHaveBeenCalledTimes(2);
    expect(t.voiceProfile.test).not.toHaveBeenCalled();
  });

  it('a retry clears the rejected part notice even when it fails to send', async () => {
    const t = setup();
    queue(t, rejected);
    await t.mount();
    await readPart(t.chunk, 0);
    await screen.findByText("Part 1 wasn't kept");
    t.chunk.mockRejectedValueOnce(new ApiFailure('offline'));

    await readPart(t.chunk, 1);

    expect(await screen.findByText("Couldn't send part 1. Check your connection.")).toBeTruthy();
    expect(screen.queryByTestId('read-notice')).toBeNull();
  });

  it('Test it with no_profile says so', async () => {
    const t = setup(null);
    await t.mount();
    mockRecorder.elapsedMs.mockReturnValue(1_000);
    t.voiceProfile.failNext('test', { code: 'no_profile', status: 404 });

    await fireEvent.press(await screen.findByTestId('test-it-button'));
    await fireEvent.press(await screen.findByText('Stop'));

    expect(await screen.findByText("You don't have a voice profile yet.")).toBeTruthy();
    expect(mockRecorder.deleteFile).toHaveBeenCalled();
  });
});
