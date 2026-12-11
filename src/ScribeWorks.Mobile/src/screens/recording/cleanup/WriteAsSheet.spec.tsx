import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react-native';
import { createFakeRecordingsApi } from '../../../core/upload/fakeUpload';
import { ApiFailure } from '../../../core/upload/RecordingsApi';
import { ServicesProvider } from '../../../services/ServicesProvider';
import { createCoreFakeServices } from '../../../services/coreFakeServices';
import type { TranscriptLine } from './LineActions';
import { WriteAsSheet } from './WriteAsSheet';

const line: TranscriptLine = { index: 1, startMs: 5000, text: 'cube control' };

async function mount(opts: { isAdmin?: boolean; line?: TranscriptLine } = {}) {
  const api = createFakeRecordingsApi();
  api.affectedIds = ['o1', 'o2', 'o3', 'o4'];
  const me = api.me;
  api.me = async () => ({ ...(await me()), isAdmin: opts.isAdmin ?? false });
  const syncVocabulary = jest.fn(async () => undefined);
  const onClose = jest.fn();
  await render(
    <ServicesProvider overrides={{ ...createCoreFakeServices(), api, syncVocabulary }}>
      <WriteAsSheet line={opts.line ?? line} serverId="srv-1" onClose={onClose} />
    </ServicesProvider>,
  );
  return { api, syncVocabulary, onClose };
}

describe('WriteAsSheet', () => {
  it('Save posts this recording and the others when ticked', async () => {
    const { api, syncVocabulary, onClose } = await mount();
    expect(screen.getByLabelText('Heard as')).toHaveDisplayValue('cube control');
    expect(await screen.findByText(/And 4 others that say/)).toBeOnTheScreen();
    expect(screen.getByRole('checkbox', { name: 'Clean up this recording again' })).toBeChecked();

    await fireEvent.changeText(screen.getByLabelText('Write as'), 'kubectl');
    await fireEvent.press(screen.getByRole('button', { name: 'Save' }));

    await waitFor(() => expect(onClose).toHaveBeenCalled());
    expect(api.addedTerms).toEqual([
      {
        list: 'mine',
        writeAs: 'kubectl',
        heardAs: ['cube control'],
        note: null,
        source: 'transcript',
        fromRecordingId: 'srv-1',
        cleanUpRecordingIds: ['srv-1', 'o1', 'o2', 'o3', 'o4'],
      },
    ]);
    expect(syncVocabulary).toHaveBeenCalledTimes(1);
  });

  it('leaves out the others when their box is cleared', async () => {
    const { api, onClose } = await mount();
    await fireEvent.press(await screen.findByRole('checkbox', { name: /And 4 others/ }));

    await fireEvent.changeText(screen.getByLabelText('Write as'), 'kubectl');
    await fireEvent.press(screen.getByRole('button', { name: 'Save' }));

    await waitFor(() => expect(onClose).toHaveBeenCalled());
    expect(api.addedTerms[0].cleanUpRecordingIds).toEqual(['srv-1']);
  });

  it('Add to vocabulary starts with heard as empty and the line as the word', async () => {
    const { api, onClose } = await mount({ line: { ...line, intent: 'add' } });
    expect(screen.getByLabelText('Heard as')).toHaveDisplayValue('');
    expect(screen.getByLabelText('Write as')).toHaveDisplayValue('cube control');
    expect(screen.queryByRole('checkbox')).toBeNull();

    await fireEvent.press(screen.getByRole('button', { name: 'Save' }));

    await waitFor(() => expect(onClose).toHaveBeenCalled());
    expect(api.addedTerms[0]).toMatchObject({
      writeAs: 'cube control',
      heardAs: [],
      cleanUpRecordingIds: [],
    });
  });

  it('Server choice locked for a member', async () => {
    await mount({ isAdmin: false });

    const server = screen.getByRole('radio', { name: 'Server, admins only' });
    expect(server).toBeDisabled();
    expect(screen.getByRole('radio', { name: 'My vocabulary' })).toBeSelected();
  });

  it('The Server segment shows the lock for a non-admin', async () => {
    await mount({ isAdmin: false });
    const server = screen.getByRole('radio', { name: 'Server, admins only' });
    expect(within(server).getByTestId('write-as-server-lock')).toBeOnTheScreen();
  });

  it('The Server segment has no lock for an admin', async () => {
    await mount({ isAdmin: true });
    const admin = await screen.findByRole('radio', { name: 'Server' });
    expect(within(admin).queryByTestId('write-as-server-lock')).not.toBeOnTheScreen();
  });

  it('lets an admin save to the server list', async () => {
    const { api, onClose } = await mount({ isAdmin: true });
    await fireEvent.press(await screen.findByRole('radio', { name: 'Server' }));

    await fireEvent.changeText(screen.getByLabelText('Write as'), 'kubectl');
    await fireEvent.press(screen.getByRole('button', { name: 'Save' }));

    await waitFor(() => expect(onClose).toHaveBeenCalled());
    expect(api.addedTerms[0].list).toBe('server');
  });

  it('a blank write-as shows the field error', async () => {
    const { api, onClose } = await mount();

    await fireEvent.press(screen.getByRole('button', { name: 'Save' }));

    expect(await screen.findByText('Write the word the way it should appear.')).toBeOnTheScreen();
    expect(api.addedTerms).toHaveLength(0);
    expect(onClose).not.toHaveBeenCalled();
  });

  it('offline keeps the sheet open', async () => {
    const { api, syncVocabulary, onClose } = await mount();
    api.addTerm = async () => {
      throw new ApiFailure('offline');
    };

    await fireEvent.changeText(screen.getByLabelText('Write as'), 'kubectl');
    await fireEvent.press(screen.getByRole('button', { name: 'Save' }));

    expect(await screen.findByText(/No connection to the server/)).toBeOnTheScreen();
    expect(onClose).not.toHaveBeenCalled();
    expect(syncVocabulary).not.toHaveBeenCalled();
  });

  it('a 403 keeps the sheet open with the server message', async () => {
    const { api, onClose } = await mount({ isAdmin: true });
    api.addTerm = async () => {
      throw new ApiFailure('client', 403);
    };

    await fireEvent.changeText(screen.getByLabelText('Write as'), 'kubectl');
    await fireEvent.press(screen.getByRole('button', { name: 'Save' }));

    expect(
      await screen.findByText("Only admins can change the server's vocabulary."),
    ).toBeOnTheScreen();
    expect(onClose).not.toHaveBeenCalled();
  });

  it('shows nothing while no line is chosen', async () => {
    await render(<WriteAsSheet line={null} serverId="srv-1" onClose={jest.fn()} />);

    expect(screen.queryByTestId('write-as-sheet')).toBeNull();
  });
});

it('WriteAsSheet: saves and closes; busy blocks a second save', async () => {
  const { api, syncVocabulary, onClose } = await mount();
  let release: () => void = () => undefined;
  const add = api.addTerm;
  api.addTerm = jest.fn(async (term) => {
    await new Promise<void>((resolve) => (release = resolve));
    return add(term);
  });

  await fireEvent.changeText(screen.getByLabelText('Write as'), 'kubectl');
  await fireEvent.press(screen.getByRole('button', { name: 'Save' }));
  await fireEvent.press(screen.getByRole('button', { name: 'Save' }));
  expect(onClose).not.toHaveBeenCalled();
  expect(api.addTerm).toHaveBeenCalledTimes(1);

  await act(async () => release());

  await waitFor(() => expect(onClose).toHaveBeenCalledTimes(1));
  expect(api.addedTerms).toHaveLength(1);
  expect(syncVocabulary).toHaveBeenCalledTimes(1);
});
