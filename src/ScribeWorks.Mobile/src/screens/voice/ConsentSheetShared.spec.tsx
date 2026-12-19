import { act, fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { createFakeVoiceProfileApi } from '../../core/voice/fakeVoiceProfileApi';
import {
  sharedEveryone,
  sharedNeedsConsent,
  sharedOwn,
  sharedPaused,
} from '../../core/voice/sharedVoice.fixture';
import type { ConsentRequest, SharedVoiceView } from '../../core/voice/types';
import { ServicesProvider } from '../../services/ServicesProvider';
import { golden, shapeDiff } from '../../upload/goldenShape';
import { ConsentSheet } from './ConsentSheet';
import { SpeakerChips } from '../recording/speakers/SpeakerChips';
import { YouMark } from './YouMark';

async function setup(shared: SharedVoiceView | null) {
  const voiceProfile = createFakeVoiceProfileApi();
  const sent: ConsentRequest[] = [];
  const send = voiceProfile.consent;
  voiceProfile.consent = async (request) => {
    sent.push(request);
    return send(request);
  };
  const onAgreed = jest.fn();
  await render(
    <ServicesProvider overrides={{ voiceProfile }}>
      <ConsentSheet
        consent={voiceProfile.pageResult.consent}
        shared={shared}
        onAgreed={onAgreed}
        onClose={jest.fn()}
      />
    </ServicesProvider>,
  );
  return { voiceProfile, sent, onAgreed };
}

const ownTick = 'I agree to ScribeWorks making and keeping my voice print as described';
const sharedTick = sharedOwn.consent.tickLabel;
const residence = sharedOwn.consent.residenceLabel;
const signLabel = 'Type your full name to sign';
const agree = () => screen.getByRole('button', { name: 'Sign and create my profile' });
const radio = (name: string) => screen.getByRole('radio', { name });
const OWN_CHOICE = 'My recordings only';
const EVERYONE_CHOICE = "Everyone's recordings on this server";
const tick = (label: string) => fireEvent.press(screen.getByLabelText(label, { exact: true }));
const typeName = (name: string) =>
  fireEvent.changeText(screen.getByLabelText(signLabel, { exact: true }), name);

describe('ConsentSheet with the choice of where you are named', () => {
  it('shared null: no choice, today’s words and one tick', async () => {
    await setup(null);

    expect(screen.queryByRole('radio')).toBeNull();
    expect(screen.queryByText('Where should ScribeWorks name you?')).toBeNull();
    expect(screen.getAllByRole('checkbox')).toHaveLength(1);
  });

  it('own state: My recordings only is picked and shows today’s words and one tick', async () => {
    await setup(sharedOwn);

    expect(radio(OWN_CHOICE).props.accessibilityState.selected).toBe(true);
    expect(radio(EVERYONE_CHOICE).props.accessibilityState.selected).toBe(false);
    expect(screen.getAllByRole('checkbox')).toHaveLength(1);
    expect(screen.queryByText(sharedOwn.consent.createIntro)).toBeNull();
  });

  it('My recordings only sends no shared part', async () => {
    const { sent } = await setup(sharedOwn);
    await tick(ownTick);
    await typeName('Lena Fischer');

    await fireEvent.press(agree());

    await waitFor(() => expect(sent).toHaveLength(1));
    expect(sent[0]).not.toHaveProperty('shared');
    expect(shapeDiff(sent[0], golden('voice-profiles/consent-request.json'))).toEqual([]);
  });

  it('Everyone’s recordings shows createIntro, the paragraphs, three ticks and the help line', async () => {
    await setup(sharedOwn);

    await fireEvent.press(radio(EVERYONE_CHOICE));

    expect(screen.getByText(/ScribeWorks will make a/)).toBeOnTheScreen();
    for (const paragraph of sharedOwn.consent.paragraphs) {
      const lead = paragraph
        .slice(paragraph.indexOf(':') + 1)
        .trim()
        .slice(0, 25);
      expect(
        screen.getByText(new RegExp(lead.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'))),
      ).toBeOnTheScreen();
    }
    expect(screen.getAllByRole('checkbox')).toHaveLength(3);
    expect(screen.getByText(sharedOwn.consent.residenceHelp)).toBeOnTheScreen();
    expect(screen.queryByText(sharedOwn.consent.intro)).toBeNull();
  });

  it('Everyone’s recordings needs all three ticks and a name, then sends the shared part', async () => {
    const { sent, onAgreed, voiceProfile } = await setup(sharedOwn);
    await fireEvent.press(radio(EVERYONE_CHOICE));

    await tick(ownTick);
    await tick(sharedTick);
    await typeName('Lena Fischer');
    expect(agree()).toBeDisabled();
    await tick(residence);
    expect(agree()).toBeEnabled();
    await fireEvent.press(agree());

    await waitFor(() => expect(sent).toHaveLength(1));
    expect(sent[0].shared).toEqual({ version: 'shared-1', agreed: true, livesOutside: true });
    expect(shapeDiff(sent[0], golden('voice-profiles/consent-request-shared.json'))).toEqual([]);
    await waitFor(() =>
      expect(onAgreed).toHaveBeenCalledWith(voiceProfile.consentResult.consentId),
    );
  });

  it('switching back and forth clears the ticks and keeps the typed name', async () => {
    await setup(sharedOwn);
    await fireEvent.press(radio(EVERYONE_CHOICE));
    await tick(ownTick);
    await tick(sharedTick);
    await typeName('Lena Fischer');

    await fireEvent.press(radio(OWN_CHOICE));
    expect(screen.getByRole('checkbox', { name: ownTick })).not.toBeChecked();
    expect(screen.getByLabelText(signLabel, { exact: true }).props.value).toBe('Lena Fischer');

    await tick(ownTick);
    await fireEvent.press(radio(EVERYONE_CHOICE));
    for (const box of screen.getAllByRole('checkbox')) expect(box).not.toBeChecked();
    expect(screen.getByLabelText(signLabel, { exact: true }).props.value).toBe('Lena Fischer');
    expect(agree()).toBeDisabled();
  });

  it.each([
    ['everyone', sharedEveryone],
    ['paused', sharedPaused],
    ['needs_consent', sharedNeedsConsent],
  ])('%s preselects Everyone’s recordings', async (_state, shared) => {
    await setup(shared);

    expect(radio(EVERYONE_CHOICE).props.accessibilityState.selected).toBe(true);
    expect(screen.getAllByRole('checkbox')).toHaveLength(3);
  });

  it('an unknown state preselects My recordings only', async () => {
    await setup({ ...sharedOwn, state: 'unknown' });

    expect(radio(OWN_CHOICE).props.accessibilityState.selected).toBe(true);
  });

  it('consent_incomplete under Everyone’s recordings names three boxes', async () => {
    const { voiceProfile, onAgreed } = await setup(sharedOwn);
    voiceProfile.failNext('consent', { code: 'consent_incomplete' });
    await fireEvent.press(radio(EVERYONE_CHOICE));
    await tick(ownTick);
    await tick(sharedTick);
    await tick(residence);
    await typeName('Lena Fischer');

    await fireEvent.press(agree());

    expect(
      await screen.findByText('Tick all three boxes and type your name to sign.'),
    ).toBeOnTheScreen();
    expect(onAgreed).not.toHaveBeenCalled();
  });

  it('shared_matching_off shows its line and keeps the ticks', async () => {
    const { voiceProfile } = await setup(sharedOwn);
    voiceProfile.failNext('consent', { code: 'shared_matching_off', status: 409 });
    await fireEvent.press(radio(EVERYONE_CHOICE));
    await tick(ownTick);
    await tick(sharedTick);
    await tick(residence);
    await typeName('Lena Fischer');

    await fireEvent.press(agree());

    expect(await screen.findByText('Shared matching is off on this server.')).toBeOnTheScreen();
    expect(screen.getByRole('checkbox', { name: residence })).toBeChecked();
  });

  it('consent_outdated and offline show their lines', async () => {
    const { voiceProfile } = await setup(sharedOwn);
    await fireEvent.press(radio(EVERYONE_CHOICE));
    await tick(ownTick);
    await tick(sharedTick);
    await tick(residence);
    await typeName('Lena Fischer');

    voiceProfile.failNext('consent', { code: 'consent_outdated' });
    await fireEvent.press(agree());
    expect(await screen.findByText(/The consent text has changed/)).toBeOnTheScreen();

    voiceProfile.failNext('consent', 'offline');
    await fireEvent.press(agree());
    expect(
      await screen.findByText("Couldn't send. Check your connection and try again."),
    ).toBeOnTheScreen();
  });

  it('changing the choice clears an error line', async () => {
    const { voiceProfile } = await setup(sharedOwn);
    voiceProfile.failNext('consent', { code: 'boom', status: 500 });
    await tick(ownTick);
    await typeName('Lena Fischer');
    await fireEvent.press(agree());
    expect(await screen.findByText("Couldn't sign. Try again.")).toBeOnTheScreen();

    await fireEvent.press(radio(EVERYONE_CHOICE));

    expect(screen.queryByText("Couldn't sign. Try again.")).toBeNull();
  });

  it('a double press sends one request', async () => {
    const { voiceProfile, sent, onAgreed } = await setup(sharedOwn);
    let release: () => void = () => undefined;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    const send = voiceProfile.consent;
    voiceProfile.consent = async (request) => {
      await gate;
      return send(request);
    };
    await fireEvent.press(radio(EVERYONE_CHOICE));
    await tick(ownTick);
    await tick(sharedTick);
    await tick(residence);
    await typeName('Lena Fischer');

    await fireEvent.press(agree());
    await fireEvent.press(agree());
    await act(async () => release());

    await waitFor(() => expect(onAgreed).toHaveBeenCalledTimes(1));
    expect(sent).toHaveLength(1);
  });
});

describe('a colleague’s match in a recording on the phone', () => {
  const page = golden('speakers/recording-page-speakers-shared-viewer.json') as {
    speakers: { rows: import('../../core/speakers/SpeakersApi').SpeakerRow[] };
  };

  it('shows the name and no You mark', async () => {
    const row = page.speakers.rows.find((r) => r.match === 'matched');
    if (!row) throw new Error('no matched row');

    await render(
      <>
        <SpeakerChips rows={[row]} onPick={jest.fn()} />
        <YouMark row={row} />
      </>,
    );

    expect(row.name).toBe('Sam Lee');
    expect(screen.getByTestId(`speaker-chip-${row.id}`)).toHaveTextContent(/Sam/);
    expect(row.isYou).toBe(false);
    expect(screen.queryByTestId('you-mark')).toBeNull();
  });
});
