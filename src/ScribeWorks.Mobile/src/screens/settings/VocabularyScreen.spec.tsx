import { fireEvent, render, screen, waitFor, within } from '@testing-library/react-native';
import { createFakeRecordingsApi } from '../../core/upload/fakeUpload';
import { createFakeVocabularyStore } from '../../core/vocabulary/fakeVocabularyStore';
import type { StoredVocabulary } from '../../core/vocabulary/types';
import { ServicesProvider } from '../../services/ServicesProvider';
import { VocabularyScreen } from './VocabularyScreen';

const stored: StoredVocabulary = {
  stamp: '2026-12-06T07:15:00Z',
  syncedAt: new Date(Date.now() - 2 * 60000).toISOString(),
  hotwords: [],
  counts: { all: 3, mine: 2, server: 1 },
  rows: [
    {
      id: 't1',
      writeAs: 'kubectl',
      heardAs: ['cube control'],
      note: null,
      list: 'mine',
      locked: false,
      overridesServer: false,
      appliedLabel: '0',
      isNew: true,
    },
    {
      id: 't2',
      writeAs: 'Halyard',
      heardAs: ['hal yard', 'howl yard'],
      note: null,
      list: 'server',
      locked: true,
      overridesServer: false,
      appliedLabel: '38×',
      isNew: false,
    },
    {
      id: 't3',
      writeAs: 'MinIO',
      heardAs: ['min io'],
      note: 'Our object store',
      list: 'mine',
      locked: false,
      overridesServer: false,
      appliedLabel: '17×',
      isNew: false,
    },
  ],
};

async function setup(sync: () => Promise<void> = async () => undefined) {
  const api = createFakeRecordingsApi();
  const vocabularyStore = createFakeVocabularyStore(stored);
  const syncVocabulary = jest.fn(sync);
  await render(
    <ServicesProvider overrides={{ api, vocabularyStore, syncVocabulary }}>
      <VocabularyScreen />
    </ServicesProvider>,
  );
  return { api, syncVocabulary };
}

describe('vocabulary screen', () => {
  it('A locked row renders the lock icon with its label', async () => {
    await setup();
    expect(await screen.findByText('Halyard')).toBeOnTheScreen();
    const lock = screen.getByLabelText('Locked, set by an admin');
    expect(lock).toBe(screen.getByTestId('vocabulary-lock'));
    expect(within(lock).getByText('Server')).toBeOnTheScreen();
    expect(within(lock).getByTestId('vocabulary-lock-icon')).toBeOnTheScreen();
  });

  it("Server words show a lock and can't be edited", async () => {
    await setup();
    expect(await screen.findByText('Halyard')).toBeOnTheScreen();
    expect(screen.getAllByTestId('vocabulary-lock')).toHaveLength(1);
    expect(screen.queryByLabelText('Edit Halyard')).not.toBeOnTheScreen();
    expect(screen.getByLabelText('Edit kubectl')).toBeOnTheScreen();
  });

  it('Mine filter shows only my words', async () => {
    await setup();
    await screen.findByText('Halyard');
    await fireEvent.press(screen.getByLabelText('Mine'));
    expect(screen.getByText('kubectl')).toBeOnTheScreen();
    expect(screen.getByText('MinIO')).toBeOnTheScreen();
    expect(screen.queryByText('Halyard')).not.toBeOnTheScreen();
  });

  it('search finds a word by what it is heard as', async () => {
    await setup();
    await screen.findByText('Halyard');
    await fireEvent.changeText(screen.getByLabelText('Find a word'), 'howl');
    expect(screen.getByText('Halyard')).toBeOnTheScreen();
    expect(screen.queryByText('kubectl')).not.toBeOnTheScreen();
  });

  it('editing my word saves and re-syncs', async () => {
    const { api, syncVocabulary } = await setup();
    await screen.findByText('MinIO');
    syncVocabulary.mockClear();
    await fireEvent.press(screen.getByLabelText('Edit MinIO'));
    await fireEvent.changeText(screen.getByLabelText('Heard as'), 'min io, mini o');
    await fireEvent.press(screen.getByText('Save'));
    await waitFor(() => expect(syncVocabulary).toHaveBeenCalledTimes(1));
    expect(api.updatedTerms).toEqual([
      {
        id: 't3',
        request: { writeAs: 'MinIO', heardAs: ['min io', 'mini o'], note: 'Our object store' },
      },
    ]);
    expect(screen.queryByLabelText('Write as')).not.toBeOnTheScreen();
  });

  it('a failed save keeps the sheet open and shows the error', async () => {
    const { api } = await setup();
    api.updateTerm = async () => {
      throw new Error('boom');
    };
    await screen.findByText('MinIO');
    await fireEvent.press(screen.getByLabelText('Edit MinIO'));
    await fireEvent.press(screen.getByText('Save'));
    expect(await screen.findByText(/was not saved/)).toBeOnTheScreen();
    expect(screen.getByLabelText('Write as')).toBeOnTheScreen();
  });

  it('offline shows the stored list', async () => {
    await setup(async () => {
      throw new Error('offline');
    });
    expect(await screen.findByText(/Couldn't reach the server/)).toBeOnTheScreen();
    expect(screen.getByText('kubectl')).toBeOnTheScreen();
    expect(screen.getByText('Halyard')).toBeOnTheScreen();
  });
});
