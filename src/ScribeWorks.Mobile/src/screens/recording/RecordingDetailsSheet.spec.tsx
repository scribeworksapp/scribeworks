import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import type { LocalRecording, Segment } from '../../core/recordings/types';
import { createFakeAiApi, type FakeAiApi } from '../../core/ai/fakeAiApi';
import { ServicesProvider } from '../../services/ServicesProvider';
import { engineModelName } from '../../models/engineModel';
import { RecordingDetailsSheet } from './RecordingDetailsSheet';
import { transcribedOn } from './transcribedOn';

const transcribed = {
  deviceLabel: 'This phone',
  modelLabel: 'whisper-small',
  whenLabel: 'Today 09:58',
};

const rec: LocalRecording = {
  id: 'rec-1',
  sourceKind: 'mic',
  sourceName: 'This phone',
  externalId: 'x',
  title: 'Call',
  recordedAt: '2026-12-05T10:00:00+07:00',
  durationMs: 60000,
  audioUri: null,
  mimeType: 'audio/mp4',
  stage: 'uploaded',
  progress: 1,
  audioUploaded: false,
  createdAt: '2026-12-05T10:00:00+07:00',
  sendToWebhooks: true,
};

async function setup(
  serverId: string | undefined,
  prepare?: (ai: FakeAiApi) => void,
  over: Partial<LocalRecording> = {},
  segments: Segment[] = [],
) {
  const ai = createFakeAiApi();
  prepare?.(ai);
  await render(
    <ServicesProvider overrides={{ ai }}>
      <RecordingDetailsSheet
        serverId={serverId}
        transcribed={transcribed}
        rec={{ ...rec, ...over }}
        segments={segments}
        onClose={jest.fn()}
      />
    </ServicesProvider>,
  );
  return ai;
}

describe('recording details', () => {
  it('ShouldShowTranscribedTokensCostAndTotal', async () => {
    const ai = await setup('srv-1');
    expect(screen.getByText('whisper-small · Today 09:58')).toBeOnTheScreen();
    expect(screen.getByText('This phone')).toBeOnTheScreen();
    expect(await screen.findByText('14,210 in · 812 out · $0.018')).toBeOnTheScreen();
    expect(screen.getByText('Claude Haiku 5.5')).toBeOnTheScreen();
    expect(screen.getByText('Cloud')).toBeOnTheScreen();
    expect(screen.getByText(/Total \$0\.018/)).toBeOnTheScreen();
    expect(ai.calls).toEqual([{ method: 'getRecordingAi', args: ['srv-1'] }]);
  });

  it('Local_ShouldSayFree', async () => {
    await setup('srv-1');
    expect(await screen.findByText('13,950 in · 13,402 out · free')).toBeOnTheScreen();
    expect(screen.getByText('Local')).toBeOnTheScreen();
  });

  it('NoAi_ShouldShowOnlyTranscribed', async () => {
    const ai = await setup('srv-1', (fake) => {
      fake.recordingAi = null;
    });
    await waitFor(() => expect(ai.calls).toHaveLength(1));
    expect(screen.getByText('whisper-small · Today 09:58')).toBeOnTheScreen();
    expect(screen.queryByText('Summary')).not.toBeOnTheScreen();
    expect(screen.queryByText(/Total/)).not.toBeOnTheScreen();
  });

  it('Waiting_ShouldNameTheProvider', async () => {
    await setup('srv-1', (fake) => {
      const view = fake.recordingAi!;
      fake.recordingAi = {
        ...view,
        tasks: view.tasks.map((t, i) => (i === 0 ? { ...t, waitingFor: 'Office GPU' } : t)),
      };
    });
    expect(await screen.findByText('Waiting for Office GPU')).toBeOnTheScreen();
  });

  it('NotUploaded_ShouldNotCallTheServer', async () => {
    const ai = await setup(undefined);
    expect(screen.getByText('whisper-small · Today 09:58')).toBeOnTheScreen();
    expect(screen.queryByText('Summary')).not.toBeOnTheScreen();
    expect(ai.calls).toEqual([]);
  });
});

describe('RecordingDetailsSheet', () => {
  it('RecordingDetailsSheet: shows the per-task rows and total', async () => {
    await setup('srv-1');
    expect(screen.getByText('Transcribed')).toBeOnTheScreen();
    expect(await screen.findByText('Claude Haiku 5.5')).toBeOnTheScreen();
    expect(screen.getByText('14,210 in · 812 out · $0.018')).toBeOnTheScreen();
    expect(screen.getByText(/Total \$0\.018/)).toBeOnTheScreen();
    expect(screen.getByTestId('recording-details')).toBeOnTheScreen();
  });

  it('two tasks this build does not know are two rows, with no duplicate key', async () => {
    const errors = jest.spyOn(console, 'error').mockImplementation(() => undefined);
    await setup('srv-1', (fake) => {
      const base = fake.recordingAi!.tasks[0];
      fake.recordingAi = {
        ...fake.recordingAi!,
        tasks: [
          { ...base, task: 'unknown', label: 'Tagging' },
          { ...base, task: 'unknown', label: 'Translating' },
        ],
      };
    });
    expect(await screen.findByText('Tagging')).toBeOnTheScreen();
    expect(screen.getByText('Translating')).toBeOnTheScreen();
    const keyWarnings = errors.mock.calls.filter((c) => String(c[0]).includes('same key'));
    errors.mockRestore();
    expect(keyWarnings).toEqual([]);
  });

  describe('languages', () => {
    const line = (text: string, language: string): Segment => ({
      startMs: 0,
      endMs: 1,
      text,
      language,
    });
    const mixed = [
      ...Array.from({ length: 4 }, () => line('one two three four five', 'en')),
      line('สวัสดีครับ'.repeat(2), 'th'),
    ];
    const spans = [
      { fromMs: 0, codes: ['en'] },
      { fromMs: 20000, codes: ['en', 'th'] },
    ];

    it('ShouldShowTheBarWithTwoPartsAndTheShares', async () => {
      await setup('srv-1', undefined, { languages: spans }, mixed);
      expect(screen.getByText('Languages')).toBeOnTheScreen();
      expect(screen.getAllByTestId('languages-bar-part')).toHaveLength(2);
      expect(screen.getByLabelText('English, then English and Thai from 0:20')).toBeOnTheScreen();
      expect(screen.getByText('EN')).toBeOnTheScreen();
      expect(screen.getByText('EN + TH')).toBeOnTheScreen();
      expect(screen.getByText(/^Heard: English \d+% · Thai \d+% of the words$/)).toBeOnTheScreen();
      expect(await screen.findByText('Written in English, the main language')).toBeOnTheScreen();
    });

    it('ShouldShowNamesAndSharesButNoBarForOneSpanWithTwoLanguages', async () => {
      await setup('srv-1', undefined, { languages: [{ fromMs: 0, codes: ['en', 'th'] }] }, mixed);
      expect(screen.queryByTestId('languages-bar')).toBeNull();
      expect(screen.getByText('English, Thai')).toBeOnTheScreen();
      expect(screen.getByText(/^Heard: English \d+% · Thai \d+% of the words$/)).toBeOnTheScreen();
    });

    it('ShouldNameAOneLanguagePartWhenItFitsAndUseTheCodeWhenItDoesNot', async () => {
      await setup('srv-1', undefined, { languages: spans, durationMs: 30000 }, mixed);
      const bar = screen.getByTestId('languages-bar');
      await fireEvent(bar, 'layout', { nativeEvent: { layout: { width: 320, height: 32 } } });
      expect(screen.getByText('English')).toBeOnTheScreen();
      expect(screen.getByText('EN + TH')).toBeOnTheScreen();
      await fireEvent(bar, 'layout', { nativeEvent: { layout: { width: 90, height: 32 } } });
      expect(screen.queryByText('English')).toBeNull();
      expect(screen.getByText('EN')).toBeOnTheScreen();
    });

    it('ShouldListWhatWasOnWhenLinesHaveNoLanguage', async () => {
      await setup('srv-1', undefined, { languages: [{ fromMs: 0, codes: ['en'] }] }, [
        { startMs: 0, endMs: 1, text: 'hi' },
      ]);
      expect(screen.getByText('Languages')).toBeOnTheScreen();
      expect(screen.queryByTestId('languages-bar')).toBeNull();
      expect(screen.getByText('English')).toBeOnTheScreen();
      expect(screen.queryByText(/Heard:/)).toBeNull();
    });

    it('ShouldDrawNoRowForAnOldRecording', async () => {
      await setup('srv-1');
      expect(screen.queryByText('Languages')).toBeNull();
    });
  });
});

describe('transcribedOn', () => {
  const when = 'Today 09:31';
  const transcribeOn = { where: 'server' as const, model: 'ref', modelLabel: 'Picked model' };

  it('a phone row names the phone and its model', () => {
    expect(transcribedOn({ engine: 'whisper-small' as never }, when)).toEqual({
      deviceLabel: 'This phone',
      modelLabel: engineModelName('whisper-small' as never),
      whenLabel: when,
    });
  });

  it('a server row names the model the server says ran', () => {
    expect(
      transcribedOn(
        { transcribeOn, server: { state: 'done', progressPct: 100, modelLabel: 'Ran model' } },
        when,
      ),
    ).toMatchObject({ modelLabel: 'Ran model', onServer: true });
  });

  it('a server row with no answer yet names the model that was picked', () => {
    expect(transcribedOn({ transcribeOn }, when)).toMatchObject({ modelLabel: 'Picked model' });
  });
});

describe('details of a server row', () => {
  it('says the model and that the server wrote it, with no phone label', async () => {
    await render(
      <ServicesProvider overrides={{ ai: createFakeAiApi() }}>
        <RecordingDetailsSheet
          transcribed={transcribedOn(
            {
              transcribeOn: { where: 'server', model: 'ref', modelLabel: 'Picked model' },
              server: { state: 'done', progressPct: 100, modelLabel: 'Whisper large-v3-turbo' },
            },
            'Today 09:31',
          )}
          rec={rec}
          segments={[]}
          onClose={jest.fn()}
        />
      </ServicesProvider>,
    );
    expect(
      screen.getByText('Whisper large-v3-turbo · on your server · Today 09:31'),
    ).toBeOnTheScreen();
    expect(screen.queryByText('This phone')).not.toBeOnTheScreen();
  });
});
