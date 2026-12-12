import { act, fireEvent, screen, waitFor, within } from '@testing-library/react-native';
import { BackHandler } from 'react-native';
import { openMenu, setupRecording } from '../../../test-support/recordingPage';

jest.mock('expo-router', () => ({
  useRouter: () => ({ back: jest.fn() }),
  useLocalSearchParams: () => ({ id: 'rec-1' }),
  useIsFocused: () => true,
  Stack: jest.requireActual('../../../test-support/expoRouterStack').Stack,
}));

const spans = [
  { fromMs: 0, codes: ['en', 'th'] },
  { fromMs: 767_000, codes: ['en'] },
];

async function openSheet() {
  const prepared = await setupRecording();
  await prepared.repo.update('rec-1', { stage: 'uploaded', serverId: 'srv-1' });
  return prepared;
}

describe('TranscribeAgainSheet', () => {
  it('on the server: names the summary, and shows As recorded with its languages', async () => {
    const { repo } = await openSheet();
    await repo.update('rec-1', { languages: spans });
    await openMenu('Transcribe again');
    await screen.findByText('The summary is made again afterwards. Which languages?');
    expect(screen.getByText('English and Thai, then English only from 12:47')).toBeOnTheScreen();
    expect(screen.getByLabelText('As recorded').props.accessibilityState.selected).toBe(true);
  });

  it('not on the server: leaves the summary sentence out', async () => {
    const { repo } = await openSheet();
    await repo.update('rec-1', { serverId: undefined, stage: 'transcribed' });
    await openMenu('Transcribe again');
    await screen.findByText('Which languages?');
    expect(screen.queryByText(/summary is made again/)).toBeNull();
  });

  it('As recorded keeps the spans, queues, and marks the transcript pending', async () => {
    const { repo, pipeline } = await openSheet();
    await repo.update('rec-1', { languages: spans });
    await openMenu('Transcribe again');
    await fireEvent.press(await screen.findByTestId('transcribe-again-go'));
    await waitFor(() => expect(pipeline.kicks).toBe(1));
    const row = await repo.get('rec-1');
    expect(row?.stage).toBe('queued');
    expect(row?.languages).toEqual(spans);
    expect(row?.transcriptPending).toBe(true);
    expect(await repo.segments('rec-1')).toEqual([]);
  });

  it('Pick them here starts with the languages heard; Thai only gives one span from 0', async () => {
    const { repo, pipeline } = await openSheet();
    await repo.clearSegments('rec-1');
    await repo.appendSegments('rec-1', [
      { startMs: 0, endMs: 4000, text: 'Hello there my friend', language: 'en' },
      { startMs: 4000, endMs: 9000, text: 'สวัสดีครับ'.repeat(4), language: 'th' },
    ]);
    await repo.update('rec-1', { languages: spans });
    await openMenu('Transcribe again');
    await fireEvent.press(await screen.findByLabelText('The same for the whole recording'));
    expect((await screen.findByLabelText('English')).props.accessibilityState.checked).toBe(true);
    expect(screen.getByLabelText('Thai').props.accessibilityState.checked).toBe(true);
    await fireEvent.press(screen.getByLabelText('English'));
    await fireEvent.press(screen.getByTestId('transcribe-again-go'));
    await waitFor(() => expect(pipeline.kicks).toBe(1));
    expect((await repo.get('rec-1'))?.languages).toEqual([{ fromMs: 0, codes: ['th'] }]);
  });

  it('a recording not uploaded yet is not marked pending', async () => {
    const { repo, pipeline } = await openSheet();
    await repo.update('rec-1', { serverId: undefined, stage: 'transcribed' });
    await openMenu('Transcribe again');
    await fireEvent.press(await screen.findByTestId('transcribe-again-go'));
    await waitFor(() => expect(pipeline.kicks).toBe(1));
    expect((await repo.get('rec-1'))?.transcriptPending).toBeUndefined();
  });

  it('an old row without spans says its one language and keeps having none', async () => {
    const { repo, pipeline } = await openSheet();
    await repo.update('rec-1', { language: 'th' });
    await openMenu('Transcribe again');
    await screen.findByText('Thai');
    await fireEvent.press(screen.getByTestId('transcribe-again-go'));
    await waitFor(() => expect(pipeline.kicks).toBe(1));
    expect((await repo.get('rec-1'))?.languages).toBeUndefined();
  });

  it('an old row with no language at all says Any language', async () => {
    await openSheet();
    await openMenu('Transcribe again');
    await screen.findByText('Any language');
  });

  it('closing the sheet changes nothing', async () => {
    const { repo, pipeline } = await openSheet();
    const handlers: (() => boolean | null | undefined)[] = [];
    jest.spyOn(BackHandler, 'addEventListener').mockImplementation((_event, callback) => {
      handlers.push(callback as () => boolean | null | undefined);
      return { remove: jest.fn() };
    });
    await openMenu('Transcribe again');
    await screen.findByText(/Which languages\?/);
    // The sheet's own onClose, as the back button calls it.
    await act(async () => void handlers.at(-1)?.());
    await waitFor(() => expect(screen.queryByText(/Which languages\?/)).toBeNull());
    expect(pipeline.kicks).toBe(0);
    expect((await repo.get('rec-1'))?.stage).toBe('uploaded');
    expect((await repo.segments('rec-1')).length).toBe(2);
  });

  it.each([
    ['another model, as sherpa-onnx:<id>', 'sherpa-onnx:parakeet-tdt-0.6b-int8', true],
    ['another model, as a bare id', 'parakeet-tdt-0.6b-int8', true],
    ['the selected model, as sherpa-onnx:<id>', 'sherpa-onnx:whisper-small', false],
    ['the selected model, as a bare id', 'whisper-small', false],
  ])('With this time: a recording made with %s', async (_name, engine, shows) => {
    const { repo } = await openSheet();
    await repo.update('rec-1', { engine });
    await openMenu('Transcribe again');
    await screen.findByText(/Which languages\?/);
    const note = screen.queryByText(/this time\./);
    if (shows) expect(note).toHaveTextContent('With Whisper small this time.');
    else expect(note).toBeNull();
  });

  it('while transcribing the menu item still opens the sheet, as for any stage', async () => {
    const { repo, pipeline } = await openSheet();
    await repo.update('rec-1', { stage: 'transcribing' });
    await openMenu('Transcribe again');
    await screen.findByText(/Which languages\?/);
    expect(pipeline.kicks).toBe(0);
  });

  it('the chips are not inside the radio; tapping the header picks the card, a chip toggles and picks it', async () => {
    const { repo } = await openSheet();
    await repo.clearSegments('rec-1');
    await repo.appendSegments('rec-1', [
      { startMs: 0, endMs: 4000, text: 'Hello there my friend', language: 'en' },
    ]);
    await openMenu('Transcribe again');
    const radio = await screen.findByLabelText('The same for the whole recording');
    expect(within(radio).queryByLabelText('English')).toBeNull();
    expect(screen.getByLabelText('English')).toBeOnTheScreen();
    expect(screen.getByLabelText('As recorded').props.accessibilityState.selected).toBe(true);
    await fireEvent.press(screen.getByLabelText('English'));
    expect(radio.props.accessibilityState.selected).toBe(true);
    expect(screen.getByLabelText('English').props.accessibilityState.checked).toBe(false);
    await fireEvent.press(screen.getByLabelText('As recorded'));
    await fireEvent.press(radio);
    expect(radio.props.accessibilityState.selected).toBe(true);
  });

  it('a language of the spans that is not heard or listed any more still has an on chip', async () => {
    const { repo } = await openSheet();
    await repo.update('rec-1', { languages: [{ fromMs: 0, codes: ['ja'] }] });
    await openMenu('Transcribe again');
    const chip = await screen.findByLabelText('Japanese');
    expect(chip.props.accessibilityState.checked).toBe(true);
  });
});
