import { act, fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { useAudioPlayer, useAudioPlayerStatus } from 'expo-audio';
import { createFakeSpeakersApi } from '../../../core/speakers/fakeSpeakersApi';
import type { SpeakerRow } from '../../../core/speakers/SpeakersApi';
import { ApiFailure } from '../../../core/upload/RecordingsApi';
import { NameSpeakerSheet, type NameSpeakerSheetProps } from './NameSpeakerSheet';

async function unnamed(): Promise<SpeakerRow> {
  const { speakers } = await createFakeSpeakersApi().get('server-1');
  const row = speakers.rows.find((r) => r.name === null);
  if (!row) throw new Error('no unnamed speaker');
  return {
    ...row,
    samples: [...row.samples, { startMs: 5000, endMs: 12_000, text: 'Second one.' }],
  };
}

async function props(over: Partial<NameSpeakerSheetProps> = {}): Promise<NameSpeakerSheetProps> {
  const api = createFakeSpeakersApi();
  return {
    speaker: await unnamed(),
    audio: { localUri: 'file:///a.m4a', remoteUrl: null },
    names: (prefix) => api.names(prefix),
    onSave: jest.fn(async () => undefined),
    onClose: jest.fn(),
    ...over,
  };
}

// The back gesture reaches the sheet as the Modal's onRequestClose; find it on the host tree above the sheet.
function requestClose() {
  let node: { props: Record<string, unknown>; parent: unknown } | null =
    screen.getByTestId('name-speaker-sheet');
  while (node && typeof node.props.onRequestClose !== 'function') node = node.parent as typeof node;
  (node?.props.onRequestClose as () => void)();
}

describe('NameSpeakerSheet', () => {
  beforeEach(() => jest.clearAllMocks());

  it('Sheet_ShouldShowTheDragHandleAtTheTop', async () => {
    await render(<NameSpeakerSheet {...await props()} />);

    expect(screen.getByTestId('sheet-grabber')).toBeOnTheScreen();
  });

  it('Sheet_ShouldShowEachSampleWithItsWordsAndPlayIt', async () => {
    const p = await props();
    const player = jest.mocked(useAudioPlayer)(null);
    await render(<NameSpeakerSheet {...p} />);

    expect(screen.getByText('“Line 4.”')).toBeOnTheScreen();
    expect(screen.getByText('“Second one.”')).toBeOnTheScreen();
    expect(screen.getByText(/Sample 2 of 2 · 7 s/)).toBeOnTheScreen();

    await fireEvent.press(screen.getByLabelText('Play sample 2'));

    await waitFor(() => expect(player.play).toHaveBeenCalled());
    expect(player.seekTo).toHaveBeenCalledWith(5);
  });

  it('Sheet_ReplayingASample_ShouldStopAtItsEnd', async () => {
    const p = await props();
    const player = jest.mocked(useAudioPlayer)(null);
    const at = (seconds: number) =>
      jest
        .mocked(useAudioPlayerStatus)
        .mockReturnValue({ playing: true, currentTime: seconds, duration: 60 } as never);
    at(0);
    const view = await render(<NameSpeakerSheet {...p} />);

    // Sample 1 ends at 56 s: play it to its end.
    await fireEvent.press(screen.getByLabelText('Play sample 1'));
    await screen.findByLabelText('Pause sample 1');
    at(50);
    await view.rerender(<NameSpeakerSheet {...p} />);
    at(56.2);
    await view.rerender(<NameSpeakerSheet {...p} />);
    await screen.findByLabelText('Play sample 1');
    expect(player.pause).toHaveBeenCalledTimes(1);

    // Sample 2 ends at 12 s. The player still reports 56.2 s from before; that must not stop it.
    await fireEvent.press(screen.getByLabelText('Play sample 2'));
    await screen.findByLabelText('Pause sample 2');
    expect(player.seekTo).toHaveBeenLastCalledWith(5);
    expect(player.pause).toHaveBeenCalledTimes(1);
    at(8);
    await view.rerender(<NameSpeakerSheet {...p} />);
    expect(screen.getByLabelText('Pause sample 2')).toBeOnTheScreen();
    at(12.1);
    await view.rerender(<NameSpeakerSheet {...p} />);
    await screen.findByLabelText('Play sample 2');
    expect(player.pause).toHaveBeenCalledTimes(2);
  });

  it('Sheet_OnOpen_ShouldNotLookUpNames', async () => {
    const names = jest.fn(async () => []);
    await render(<NameSpeakerSheet {...await props({ names })} />);

    expect(names).not.toHaveBeenCalled();
  });

  it('Sheet_WithNoAudio_ShouldHidePlay', async () => {
    const p = await props({ audio: { localUri: null, remoteUrl: null } });
    await render(<NameSpeakerSheet {...p} />);

    expect(screen.getByText('“Line 4.”')).toBeOnTheScreen();
    expect(screen.queryByLabelText('Play sample 1')).toBeNull();
  });

  it('Sheet_RemoteAudio_ShouldRefreshHeadersBeforePlay', async () => {
    const prepareRemotePlay = jest.fn(async () => ({ Authorization: 'Bearer fresh' }));
    const p = await props({
      audio: { localUri: null, remoteUrl: 'https://scribe.example/audio' },
      prepareRemotePlay,
    });
    const player = jest.mocked(useAudioPlayer)(null);
    await render(<NameSpeakerSheet {...p} />);

    await fireEvent.press(screen.getByLabelText('Play sample 1'));

    await waitFor(() => expect(player.play).toHaveBeenCalled());
    expect(player.replace).toHaveBeenCalledWith({
      uri: 'https://scribe.example/audio',
      headers: { Authorization: 'Bearer fresh' },
    });
    // A new source would make expo-audio hand back a new player, and the old one would play nothing.
    expect(jest.mocked(useAudioPlayer).mock.calls.every(([source]) => source === null)).toBe(true);
  });

  it('Sheet_RemoteAudio_WhenClosedBeforeHeaders_ShouldNotTouchPlayer', async () => {
    let resolve: (headers: Record<string, string>) => void = () => undefined;
    const prepareRemotePlay = jest.fn(
      () => new Promise<Record<string, string>>((r) => (resolve = r)),
    );
    const p = await props({
      audio: { localUri: null, remoteUrl: 'https://scribe.example/audio' },
      prepareRemotePlay,
    });
    const player = jest.mocked(useAudioPlayer)(null);
    const view = await render(<NameSpeakerSheet {...p} />);

    await fireEvent.press(screen.getByLabelText('Play sample 1'));
    await waitFor(() => expect(prepareRemotePlay).toHaveBeenCalled());
    await view.rerender(<NameSpeakerSheet {...p} speaker={null} />);
    await act(async () => resolve({ Authorization: 'Bearer fresh' }));

    expect(player.replace).not.toHaveBeenCalled();
    expect(player.play).not.toHaveBeenCalled();
  });

  it('Sheet_RemoteAudio_WhenPrepareReturnsNull_ShouldNotPlay', async () => {
    const prepareRemotePlay = jest.fn(async () => null);
    const p = await props({
      audio: { localUri: null, remoteUrl: 'https://scribe.example/audio' },
      prepareRemotePlay,
    });
    const player = jest.mocked(useAudioPlayer)(null);
    await render(<NameSpeakerSheet {...p} />);

    await fireEvent.press(screen.getByLabelText('Play sample 1'));

    await waitFor(() => expect(prepareRemotePlay).toHaveBeenCalled());
    expect(player.play).not.toHaveBeenCalled();
  });

  it('Sheet_Typing_ShouldListNamesFromNames', async () => {
    await render(<NameSpeakerSheet {...await props()} />);

    await fireEvent.changeText(screen.getByLabelText('Speaker name'), 'Le');

    expect(await screen.findByText('Lena Fischer')).toBeOnTheScreen();
    expect(screen.getByText('2 recordings')).toBeOnTheScreen();
    expect(screen.queryByText('Sam Ortiz')).toBeNull();

    await fireEvent.press(screen.getByLabelText('Use Lena Fischer'));
    expect(screen.getByLabelText('Speaker name').props.value).toBe('Lena Fischer');
  });

  it('Sheet_WhenNamesRejects_ShouldListNothingAndStillAllowTyping', async () => {
    const names = jest.fn(async () => {
      throw new ApiFailure('offline');
    });
    const p = await props({ names });
    await render(<NameSpeakerSheet {...p} />);

    await fireEvent.changeText(screen.getByLabelText('Speaker name'), 'Zed');

    await waitFor(() => expect(names).toHaveBeenCalledWith('Zed'));
    expect(screen.queryByLabelText(/^Use /)).toBeNull();
    expect(screen.getByLabelText('Name Zed')).toBeOnTheScreen();
  });

  it('Sheet_Save_ShouldCallOnSaveWithTheTrimmedName', async () => {
    const p = await props();
    await render(<NameSpeakerSheet {...p} />);

    await fireEvent.changeText(screen.getByLabelText('Speaker name'), '  Jo Park ');
    expect(screen.getByText('Name Jo Park')).toBeOnTheScreen();
    await fireEvent.press(screen.getByLabelText('Name Jo Park'));

    await waitFor(() => expect(p.onSave).toHaveBeenCalledWith('Jo Park'));
  });

  it('Sheet_WhenOnSaveRejects_ShouldStayOpenAndSayItCouldNotSave', async () => {
    const onClose = jest.fn();
    const onSave = jest.fn(async () => {
      throw new ApiFailure('offline');
    });
    await render(<NameSpeakerSheet {...await props({ onSave, onClose })} />);

    await fireEvent.changeText(screen.getByLabelText('Speaker name'), 'Jo');
    await fireEvent.press(screen.getByLabelText('Name Jo'));

    expect(await screen.findByText(/Could not save/)).toBeOnTheScreen();
    expect(onClose).not.toHaveBeenCalled();
    expect(screen.getByTestId('name-speaker-sheet')).toBeOnTheScreen();
  });

  it.each([
    ['blank', '   '],
    ['over 100 characters', 'x'.repeat(101)],
  ])('Sheet_BlankOrOver100Chars_ShouldNotSave (%s)', async (_label, value) => {
    const p = await props();
    await render(<NameSpeakerSheet {...p} />);

    await fireEvent.changeText(screen.getByLabelText('Speaker name'), value);
    await fireEvent.press(screen.getByLabelText('Name'));

    expect(p.onSave).not.toHaveBeenCalled();
  });

  it('Sheet_WhenSpeakerHasAName_ShouldStartWithIt', async () => {
    const api = createFakeSpeakersApi();
    const named = (await api.get('server-1')).speakers.rows[0];
    await render(<NameSpeakerSheet {...await props({ speaker: named })} />);

    expect(screen.getByLabelText('Speaker name').props.value).toBe('Mara Okafor');
    expect(screen.getByText('Rename Mara Okafor')).toBeOnTheScreen();
    expect(screen.getByLabelText('Name Mara Okafor')).toBeOnTheScreen();
  });

  it('Sheet_OnBackGesture_ShouldClose', async () => {
    const p = await props();
    await render(<NameSpeakerSheet {...p} />);

    await act(async () => requestClose());
    expect(p.onClose).toHaveBeenCalledTimes(1);
    await fireEvent.press(screen.getByLabelText('Close'));
    expect(p.onClose).toHaveBeenCalledTimes(2);
  });

  it('Sheet_WhenNoSpeaker_ShouldRenderNothing', async () => {
    await render(<NameSpeakerSheet {...await props({ speaker: null })} />);

    expect(screen.queryByTestId('name-speaker-sheet')).toBeNull();
  });
});
