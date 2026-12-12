import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { rowWithSpeakers } from '../../../core/recordings/speakerRows.fixture';
import { createFakeSpeakerRerun } from '../../../core/speakers/fakeSpeakerRerun';
import { createCoreFakeServices } from '../../../services/coreFakeServices';
import { ServicesProvider } from '../../../services/ServicesProvider';
import { PeopleSheet } from './PeopleSheet';

const rec = rowWithSpeakers('done', { speakers: { where: 'phone', count: 4 } });

function mount(
  speakerRerun = createFakeSpeakerRerun(() => 'phone'),
  row = rec,
  onClose = jest.fn(),
) {
  return {
    speakerRerun,
    onClose,
    ui: (
      <ServicesProvider overrides={{ ...createCoreFakeServices(), speakerRerun }}>
        <PeopleSheet rec={row} onClose={onClose} />
      </ServicesProvider>
    ),
  };
}

describe('PeopleSheet', () => {
  it('Sheet_PickingThree_ReRunsWithThree', async () => {
    const { ui, speakerRerun, onClose } = mount();
    await render(ui);
    await fireEvent.press(screen.getByLabelText('3'));
    expect(screen.getByText('Find the speakers again with 3 people?')).toBeOnTheScreen();
    expect(speakerRerun.calls).toEqual([]);
    await fireEvent.press(screen.getByLabelText('Find again with 3 people'));
    await act(async () => undefined);
    expect(speakerRerun.calls).toEqual([{ recordingId: 'rec-1', people: 3 }]);
    expect(onClose).toHaveBeenCalled();
  });

  it('Sheet_Auto_ReRunsWithAuto', async () => {
    const { ui, speakerRerun } = mount();
    await render(ui);
    await fireEvent.press(screen.getByLabelText('Find again with Auto'));
    await act(async () => undefined);
    expect(speakerRerun.calls).toEqual([{ recordingId: 'rec-1', people: 'auto' }]);
  });

  it('Sheet_WhenTheReRunFails_ShowsTheErrorAndTryAgainCallsItAgainWithTheSameNumber', async () => {
    const speakerRerun = createFakeSpeakerRerun(() => 'phone');
    const attempts: (number | 'auto')[] = [];
    speakerRerun.rerun = async (_id, people) => {
      attempts.push(people);
      throw new Error('The saved speaker windows are gone');
    };
    const { ui, onClose } = mount(speakerRerun);
    await render(ui);
    await fireEvent.press(screen.getByLabelText('5'));
    await fireEvent.press(screen.getByLabelText('Find again with 5 people'));
    await act(async () => undefined);
    expect(screen.getByTestId('people-error')).toBeOnTheScreen();
    expect(screen.getByText(/The saved speaker windows are gone/)).toBeOnTheScreen();
    await fireEvent.press(screen.getByLabelText('Try again'));
    await act(async () => undefined);
    expect(attempts).toEqual([5, 5]);
    expect(onClose).not.toHaveBeenCalled();
  });

  it('Sheet_OnThePhone_SaysWhereItRunsAndWhatStays', async () => {
    await render(mount().ui);
    expect(screen.getByText(/Runs on this phone/)).toBeOnTheScreen();
    expect(screen.getByText(/Names you gave stay with the voice/)).toBeOnTheScreen();
  });

  it('Sheet_WhenTheAudioHasLeftThePhone_SaysItRunsOnTheServer', async () => {
    const row = rowWithSpeakers('done', { audioUploaded: true, serverId: 's-1' });
    await render(
      mount(
        createFakeSpeakerRerun(() => 'server'),
        row,
      ).ui,
    );
    expect(screen.getByText(/Runs on your server/)).toBeOnTheScreen();
    expect(screen.getByText("You'll see the new speakers after the next sync.")).toBeOnTheScreen();
  });

  it('Sheet_StartsOnThePeopleCountTheRunUsed', async () => {
    const row = rowWithSpeakers('done', { speakers: { expected: 4, where: 'phone' } });
    await render(mount(undefined, row).ui);
    expect(screen.getByRole('button', { name: '4', selected: true })).toBeOnTheScreen();
  });
});

it('PeopleSheet: picking 3 and Find again calls the rerun', async () => {
  const { ui, speakerRerun, onClose } = mount();
  await render(ui);

  await fireEvent.press(screen.getByRole('button', { name: '3' }));
  await fireEvent.press(screen.getByRole('button', { name: 'Find again with 3 people' }));
  await act(async () => undefined);

  expect(speakerRerun.calls).toEqual([{ recordingId: 'rec-1', people: 3 }]);
  expect(onClose).toHaveBeenCalled();
});
