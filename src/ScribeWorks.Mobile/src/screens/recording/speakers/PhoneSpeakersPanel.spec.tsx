import { act, fireEvent, render, screen, within } from '@testing-library/react-native';
import { createMemoryRepo } from '../../../core/recordings/memoryRepo';
import { rowWithSpeakers, turnsFourSpeakers } from '../../../core/recordings/speakerRows.fixture';
import type { LocalRecording } from '../../../core/recordings/types';
import { createFakeSpeakersApi } from '../../../core/speakers/fakeSpeakersApi';
import { ApiFailure } from '../../../core/upload/RecordingsApi';
import { createFakeSpeakerRerun } from '../../../core/speakers/fakeSpeakerRerun';
import { createCoreFakeServices } from '../../../services/coreFakeServices';
import { ServicesProvider } from '../../../services/ServicesProvider';
import { PhoneSpeakersPanel } from './PhoneSpeakersPanel';

const MIN = 60_000;

async function seeded(
  state: Parameters<typeof rowWithSpeakers>[0],
  overrides: Parameters<typeof rowWithSpeakers>[1] = {},
  where: 'phone' | 'server' | 'none' = 'phone',
) {
  const repo = createMemoryRepo();
  const { recording } = await repo.add({
    sourceKind: 'mic',
    sourceName: 'Phone mic',
    externalId: 'ext-1',
    title: 'Team meeting',
    recordedAt: '2026-12-05T07:15:00+07:00',
    durationMs: 25 * MIN,
    audioUri: 'file:///a.m4a',
    mimeType: 'audio/mp4',
  });
  const wanted = rowWithSpeakers(state, { speakers: { where: 'phone', count: 4 }, ...overrides });
  await repo.update(recording.id, { speakers: wanted.speakers });
  if (overrides.audioUploaded !== undefined || overrides.serverId !== undefined)
    await repo.update(recording.id, {
      audioUploaded: overrides.audioUploaded ?? false,
      serverId: overrides.serverId,
    });
  await repo.appendSegments(
    recording.id,
    turnsFourSpeakers.map((t, i) => ({
      startMs: t.startMs,
      endMs: t.endMs,
      text: `Line ${i + 1}.`,
      speaker: t.speaker,
    })),
  );
  await repo.saveTurns(recording.id, turnsFourSpeakers);
  const rec = (await repo.get(recording.id)) as LocalRecording;
  const speakerRerun = createFakeSpeakerRerun(() => where);
  const services = { ...createCoreFakeServices(), repo, speakerRerun };
  return { rec, repo, speakerRerun, services };
}

describe('PhoneSpeakersPanel', () => {
  it('Panel_Offline_ShouldShowFourChipsAndChange', async () => {
    const { rec, services } = await seeded('done');
    await render(
      <ServicesProvider overrides={services}>
        <PhoneSpeakersPanel rec={rec} />
      </ServicesProvider>,
    );
    expect(await screen.findByTestId('phone-speakers-panel')).toBeOnTheScreen();
    for (const n of [1, 2, 3, 4])
      expect(screen.getByTestId(`speaker-chip-speaker-${n}`)).toBeOnTheScreen();
    expect(screen.getByText('Found on this phone')).toBeOnTheScreen();
    expect(screen.getByText('· 4 people')).toBeOnTheScreen();
    expect(screen.getByText(/Change/)).toBeOnTheScreen();
    expect(screen.getAllByText('Line 1.').length).toBeGreaterThan(0);
  });

  it('Panel_LongTranscript_ShouldScrollItsLines', async () => {
    const { rec, services } = await seeded('done');
    await render(
      <ServicesProvider overrides={services}>
        <PhoneSpeakersPanel rec={rec} />
      </ServicesProvider>,
    );
    const panel = await screen.findByTestId('phone-speakers-panel');
    // The lines and the Found line sit inside a scroll view that fills the panel.
    const scroller = within(panel).getByTestId('phone-speakers-lines');
    expect(scroller.type).toBe('RCTScrollView');
    expect(within(scroller).getAllByText('Line 1.').length).toBeGreaterThan(0);
    expect(within(scroller).getByText('Found on this phone')).toBeOnTheScreen();
    expect(within(scroller).getByText('· 4 people')).toBeOnTheScreen();
    expect(panel).toHaveStyle({ flex: 1 });
  });

  it('Panel_WhenPendingOrRunning_ShouldRenderNothing', async () => {
    for (const state of ['pending', 'running'] as const) {
      const { rec, services } = await seeded(state);
      const view = await render(
        <ServicesProvider overrides={services}>
          <PhoneSpeakersPanel rec={rec} />
        </ServicesProvider>,
      );
      await act(async () => undefined);
      expect(screen.queryByTestId('phone-speakers-panel')).toBeNull();
      expect(screen.queryByText(/Change/)).toBeNull();
      await view.unmount();
    }
  });

  it('Panel_WhenNothingCanRerun_ShouldHideChange', async () => {
    const { rec, services } = await seeded('done', {}, 'none');
    await render(
      <ServicesProvider overrides={services}>
        <PhoneSpeakersPanel rec={rec} />
      </ServicesProvider>,
    );
    await screen.findByTestId('phone-speakers-panel');
    expect(screen.queryByText(/Change/)).toBeNull();
  });

  it('Panel_NamingASpeaker_ShouldStoreTheNameForTheUpload', async () => {
    const { rec, repo, services } = await seeded('done');
    await render(
      <ServicesProvider overrides={services}>
        <PhoneSpeakersPanel rec={rec} />
      </ServicesProvider>,
    );
    await screen.findByTestId('phone-speakers-panel');
    await fireEvent.press(screen.getAllByTestId('speaker-name-speaker-1')[0]);
    await fireEvent.changeText(screen.getByLabelText('Speaker name'), 'Mara Okafor');
    await fireEvent.press(screen.getByLabelText('Name Mara Okafor'));
    await act(async () => undefined);
    expect((await repo.get(rec.id))?.speakers?.names).toEqual({ 1: 'Mara Okafor' });
  });

  it('Panel_AfterTheUpload_ShouldNotOfferNaming', async () => {
    const { rec, services } = await seeded('done', { audioUploaded: true, serverId: 's-1' });
    const api = createFakeSpeakersApi();
    api.failWith('get', new ApiFailure('offline'));
    await render(
      <ServicesProvider overrides={{ ...services, speakers: api }}>
        <PhoneSpeakersPanel rec={rec} />
      </ServicesProvider>,
    );
    await screen.findByTestId('phone-speakers-panel');
    expect(screen.queryByLabelText('Name Speaker 1')).toBeNull();
  });

  it('Panel_WhenTheServerHasTheSpeakers_ShouldStepAside', async () => {
    const { rec, services } = await seeded('done', { audioUploaded: true, serverId: 's-1' });
    await render(
      <ServicesProvider overrides={services}>
        <PhoneSpeakersPanel rec={rec} />
      </ServicesProvider>,
    );
    await act(async () => undefined);
    expect(screen.queryByTestId('phone-speakers-panel')).toBeNull();
  });

  it('Panel_ChangeButton_ShouldOpenTheSheet', async () => {
    const { rec, services } = await seeded('done');
    await render(
      <ServicesProvider overrides={services}>
        <PhoneSpeakersPanel rec={rec} />
      </ServicesProvider>,
    );
    await fireEvent.press(await screen.findByTestId('change-people'));
    // The library's jest mock renders BottomSheetView without its testID, so find the sheet by its heading.
    expect(screen.getByRole('header', { name: /^Find the speakers again/ })).toBeOnTheScreen();
  });

  it("you-mark mounts once, on the owner's first turn", async () => {
    const { rec, services } = await seeded('done', {
      speakers: { where: 'phone', count: 4, owner: { number: 2, score: 0.61, modelSha: 'sha' } },
    });
    await render(
      <ServicesProvider overrides={services}>
        <PhoneSpeakersPanel rec={rec} />
      </ServicesProvider>,
    );
    await screen.findByTestId('phone-speakers-panel');

    const marks = screen.getAllByTestId('you-mark');
    expect(marks).toHaveLength(1);
    // Speaker 2 has four turns; the mark is inside the first of their headers.
    const headers = screen.getAllByTestId('speaker-name-speaker-2');
    expect(within(headers[0]).getAllByTestId('you-mark')).toHaveLength(1);
  });

  it('no you-mark without an owner', async () => {
    const { rec, services } = await seeded('done');
    await render(
      <ServicesProvider overrides={services}>
        <PhoneSpeakersPanel rec={rec} />
      </ServicesProvider>,
    );
    await screen.findByTestId('phone-speakers-panel');

    expect(screen.queryByTestId('you-mark')).toBeNull();
  });
});
