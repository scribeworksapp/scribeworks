import { act, fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { Alert, StyleSheet } from 'react-native';
import { createFakeVoiceProfileApi } from '../../core/voice/fakeVoiceProfileApi';
import type { FakeVoiceProfileApi } from '../../core/voice/fakeVoiceProfileApi';
import {
  sharedEveryone,
  sharedNeedsConsent,
  sharedNamed,
  sharedOwn,
  sharedPaused,
} from '../../core/voice/sharedVoice.fixture';
import type {
  SharedConsentRequest,
  SharedVoiceView,
  VoiceProfilePage,
} from '../../core/voice/types';
import { ServicesProvider } from '../../services/ServicesProvider';
import { fonts } from '../../theme';
import { golden } from '../../upload/goldenShape';
import { VoiceProfileScreen } from './VoiceProfileScreen';

const mockPush = jest.fn();
jest.mock('expo-router', () => ({
  useRouter: () => ({ push: mockPush }),
}));

beforeEach(() => {
  mockPush.mockClear();
  jest.restoreAllMocks();
});

const readyPage = (shared: SharedVoiceView | null, file = 'voice-profile-page-ready.json') => ({
  ...(golden(`voice-profiles/${file}`) as VoiceProfilePage),
  shared,
});

async function show(
  pageResult: VoiceProfilePage,
  tweak: (fake: FakeVoiceProfileApi) => void = () => undefined,
) {
  const voiceProfile = createFakeVoiceProfileApi({ pageResult });
  tweak(voiceProfile);
  const syncs: string[] = [];
  const syncVoicePrint = async () => {
    syncs.push('sync');
  };
  await render(
    <ServicesProvider overrides={{ voiceProfile, syncVoicePrint }}>
      <VoiceProfileScreen />
    </ServicesProvider>,
  );
  return { voiceProfile, syncs };
}

const mine = () => screen.getByRole('radio', { name: 'My recordings only' });
const everyone = () => screen.getByRole('radio', { name: "Everyone's recordings" });
const signButton = () => screen.getByRole('button', { name: 'Sign' });

async function fillSheet(name = 'Lena Fischer', ticks = 2) {
  const consent = sharedOwn.consent;
  if (ticks > 0) await fireEvent.press(screen.getByLabelText(consent.tickLabel, { exact: true }));
  if (ticks > 1) {
    await fireEvent.press(screen.getByLabelText(consent.residenceLabel, { exact: true }));
  }
  await fireEvent.changeText(screen.getByLabelText(consent.signLabel, { exact: true }), name);
}

describe('P1: Where you are named', () => {
  it('own: two radios, My recordings only picked, with the server words', async () => {
    await show(readyPage(sharedOwn));
    await screen.findByText("Where you're named");

    expect(mine()).toBeSelected();
    expect(everyone()).not.toBeSelected();
    expect(screen.getByText(sharedOwn.ownLabel)).toBeOnTheScreen();
    expect(screen.getByText(sharedOwn.everyoneLabel)).toBeOnTheScreen();
    expect(screen.queryByTestId('shared-notice')).not.toBeOnTheScreen();
  });

  it('everyone: Everyone is picked', async () => {
    await show(readyPage(sharedEveryone));
    await screen.findByText("Where you're named");

    expect(everyone()).toBeSelected();
    expect(mine()).not.toBeSelected();
    expect(screen.getByText(sharedEveryone.everyoneLabel)).toBeOnTheScreen();
  });

  it('paused: shows the notice, keeps Everyone picked and lets the person go back', async () => {
    await show(readyPage(sharedPaused));

    expect(await screen.findByText(sharedPaused.noticeLabel!)).toBeOnTheScreen();
    expect(everyone()).toBeSelected();
    await fireEvent.press(mine());
    expect(screen.getByText('Go back to your recordings only?')).toBeOnTheScreen();
  });

  it('needs_consent: shows the notice with My recordings only picked', async () => {
    await show(readyPage(sharedNeedsConsent));

    expect(await screen.findByText(sharedNeedsConsent.noticeLabel!)).toBeOnTheScreen();
    expect(mine()).toBeSelected();
    await fireEvent.press(everyone());
    expect(screen.getByText(sharedOwn.consent.title)).toBeOnTheScreen();
  });

  it('an unknown state shows both choices disabled and the newer-version line', async () => {
    await show(readyPage({ ...sharedOwn, state: 'unknown' }));
    await screen.findByText("Where you're named");

    expect(mine()).toBeDisabled();
    expect(everyone()).toBeDisabled();
    expect(mine()).not.toBeSelected();
    expect(everyone()).not.toBeSelected();
    expect(screen.getByText('This needs a newer version of the app.')).toBeOnTheScreen();
    await fireEvent.press(everyone());
    expect(screen.queryByText(sharedOwn.consent.title)).not.toBeOnTheScreen();
  });

  it.each([
    ['none', 'voice-profile-page-none.json'],
    ['off', 'voice-profile-page-off.json'],
    ['needs_remake', 'voice-profile-page-needs-remake.json'],
    ['needs_consent', 'voice-profile-page-needs-consent.json'],
  ])('a %s page shows no choice, even with shared set', async (_name, file) => {
    await show(readyPage(sharedOwn, file));
    await waitFor(() => expect(screen.queryByText('Loading…')).not.toBeOnTheScreen());

    expect(screen.queryByText("Where you're named")).not.toBeOnTheScreen();
    expect(screen.queryByRole('radio')).not.toBeOnTheScreen();
  });

  it('a page without shared renders as before', async () => {
    await show(readyPage(null));
    await screen.findByText('Where it is');

    expect(screen.queryByText("Where you're named")).not.toBeOnTheScreen();
    expect(screen.getByLabelText(/^Test it/)).toBeOnTheScreen();
  });

  it('pressing the choice already picked does nothing', async () => {
    await show(readyPage(sharedOwn));
    await screen.findByText("Where you're named");

    await fireEvent.press(mine());

    expect(screen.queryByText('Go back to your recordings only?')).not.toBeOnTheScreen();
  });
});

describe('P2: signing', () => {
  const open = async (voiceProfile?: (fake: FakeVoiceProfileApi) => void) => {
    const shown = await show(readyPage(sharedOwn), voiceProfile);
    await fireEvent.press(await screen.findByRole('radio', { name: "Everyone's recordings" }));
    return shown;
  };

  it("opens with the server's words, two ticks and the name", async () => {
    await open();
    const consent = sharedOwn.consent;

    expect(screen.getByText(consent.title)).toBeOnTheScreen();
    expect(
      screen.getByText(/Sign here to let ScribeWorks use the same voice print/),
    ).toBeOnTheScreen();
    expect(screen.getByText(/Whose recordings:/)).toBeOnTheScreen();
    expect(screen.getByRole('checkbox', { name: consent.tickLabel })).toBeOnTheScreen();
    expect(screen.getByRole('checkbox', { name: consent.residenceLabel })).toBeOnTheScreen();
    expect(screen.getByLabelText(consent.signLabel)).toBeOnTheScreen();
    expect(signButton()).toBeDisabled();
  });

  it('bolds voice print and biometric identifier in the intro and only the lead-ins in the paragraphs', async () => {
    await open();
    const bold: string[] = [];
    const walk = (node: unknown) => {
      if (Array.isArray(node)) return node.forEach(walk);
      if (typeof node !== 'object' || node === null) return;
      const { props, children } = node as {
        props?: { style?: unknown };
        children?: unknown[] | null;
      };
      if (
        StyleSheet.flatten(props?.style as never)?.fontFamily === fonts.bold &&
        typeof children?.[0] === 'string'
      ) {
        bold.push(children[0]);
      }
      walk(children);
    };
    walk(screen.toJSON());
    const { intro, paragraphs } = sharedOwn.consent;
    const inConsentText = bold.filter((text) =>
      [intro, ...paragraphs].some((t) => t.includes(text)),
    );

    expect(inConsentText).toEqual([
      'voice print',
      'biometric identifier',
      "What it's for:",
      'Who will know:',
      'Whose recordings:',
      "Where it's kept:",
      'Changing your mind:',
    ]);
  });

  it('keeps Sign disabled until both ticks and a name', async () => {
    await open();

    await fillSheet('Lena Fischer', 1);
    expect(signButton()).toBeDisabled();
    await fireEvent.press(screen.getByLabelText(sharedOwn.consent.residenceLabel, { exact: true }));
    expect(signButton()).toBeEnabled();
    await fireEvent.changeText(screen.getByLabelText(sharedOwn.consent.signLabel), '   ');
    expect(signButton()).toBeDisabled();
  });

  it('sends the version, both agreements, the trimmed name, a locale and the phone name, then shows the new page', async () => {
    const { voiceProfile } = await open();
    const sent: SharedConsentRequest[] = [];
    const send = voiceProfile.signShared;
    voiceProfile.signShared = async (request) => {
      sent.push(request);
      return send(request);
    };
    await fillSheet('  Lena Fischer  ');

    await fireEvent.press(signButton());

    await waitFor(() => expect(everyone()).toBeSelected());
    expect(sent).toHaveLength(1);
    expect(sent[0]).toEqual({
      version: 'shared-1',
      agreed: true,
      livesOutside: true,
      signedName: 'Lena Fischer',
      locale: expect.any(String),
      client: expect.any(String),
    });
    expect(screen.queryByText(sharedOwn.consent.title)).not.toBeOnTheScreen();
    expect(screen.getByText(sharedEveryone.everyoneLabel)).toBeOnTheScreen();
  });

  it('Not now closes the sheet and leaves the choice', async () => {
    const { voiceProfile } = await open();
    const sign = jest.spyOn(voiceProfile, 'signShared');

    await fireEvent.press(screen.getByRole('button', { name: 'Not now' }));

    expect(screen.queryByText(sharedOwn.consent.title)).not.toBeOnTheScreen();
    expect(mine()).toBeSelected();
    expect(sign).not.toHaveBeenCalled();
  });

  it('shows a failure in the sheet and keeps it open and the choice as it was', async () => {
    await open((fake) => fake.failNext('signShared', { code: 'shared_matching_off', status: 409 }));
    await fillSheet();

    await fireEvent.press(signButton());

    expect(await screen.findByText('Shared matching is off on this server.')).toBeOnTheScreen();
    expect(screen.getByText(sharedOwn.consent.title)).toBeOnTheScreen();
    expect(signButton()).toBeEnabled();
  });

  it('says so when offline, and a second try can succeed', async () => {
    await open((fake) => fake.failNext('signShared', 'offline'));
    await fillSheet();

    await fireEvent.press(signButton());
    expect(
      await screen.findByText("Couldn't send. Check your connection and try again."),
    ).toBeOnTheScreen();
    await fireEvent.press(signButton());

    await waitFor(() => expect(everyone()).toBeSelected());
  });

  it('a changed consent text says to open it again', async () => {
    await open((fake) => fake.failNext('signShared', { code: 'consent_outdated', status: 400 }));
    await fillSheet();

    await fireEvent.press(signButton());

    expect(await screen.findByText(/The consent text has changed/)).toBeOnTheScreen();
  });

  it('a double tap sends once', async () => {
    const { voiceProfile } = await open();
    let finish: (page: VoiceProfilePage) => void = () => undefined;
    const sign = jest.spyOn(voiceProfile, 'signShared').mockImplementation(
      () =>
        new Promise<VoiceProfilePage>((resolve) => {
          finish = resolve;
        }),
    );
    await fillSheet();

    await fireEvent.press(signButton());
    await fireEvent.press(signButton());

    expect(sign).toHaveBeenCalledTimes(1);
    await act(async () => finish(readyPage(sharedEveryone)));
  });
});

describe('W8: going back', () => {
  const named = { ...sharedEveryone, named: sharedNamed };
  const unnamed = { ...sharedEveryone, named: null };
  const tick = () => screen.getByRole('checkbox', { name: sharedNamed.removeLabel });
  const goBack = () => screen.getByRole('button', { name: 'My recordings only' });

  it('asks first, with the remove-my-name tick off, when named is set', async () => {
    const { voiceProfile } = await show(readyPage(named));
    const call = jest.spyOn(voiceProfile, 'ownOnly');

    await fireEvent.press(await screen.findByRole('radio', { name: 'My recordings only' }));

    expect(screen.getByText('Go back to your recordings only?')).toBeOnTheScreen();
    expect(tick()).not.toBeChecked();
    expect(call).not.toHaveBeenCalled();
  });

  it('without the tick sends removeNames false and shows the page', async () => {
    const { voiceProfile } = await show(readyPage(named));
    await fireEvent.press(await screen.findByRole('radio', { name: 'My recordings only' }));

    await fireEvent.press(goBack());

    await waitFor(() => expect(mine()).toBeSelected());
    expect(voiceProfile.removeNames).toEqual([false]);
    expect(screen.queryByText('Go back to your recordings only?')).not.toBeOnTheScreen();
  });

  it('with the tick sends removeNames true', async () => {
    const { voiceProfile } = await show(readyPage(named));
    await fireEvent.press(await screen.findByRole('radio', { name: 'My recordings only' }));
    await fireEvent.press(tick());
    expect(tick()).toBeChecked();

    await fireEvent.press(goBack());

    await waitFor(() => expect(mine()).toBeSelected());
    expect(voiceProfile.removeNames).toEqual([true]);
  });

  it('offers no tick when nothing is named, and sends false', async () => {
    const { voiceProfile } = await show(readyPage(unnamed));
    await fireEvent.press(await screen.findByRole('radio', { name: 'My recordings only' }));

    expect(screen.queryByRole('checkbox')).not.toBeOnTheScreen();
    await fireEvent.press(goBack());

    await waitFor(() => expect(mine()).toBeSelected());
    expect(voiceProfile.removeNames).toEqual([false]);
  });

  it('Cancel leaves the choice and calls nothing', async () => {
    const { voiceProfile } = await show(readyPage(named));
    const call = jest.spyOn(voiceProfile, 'ownOnly');
    await fireEvent.press(await screen.findByRole('radio', { name: 'My recordings only' }));

    await fireEvent.press(screen.getByRole('button', { name: 'Cancel' }));

    expect(screen.queryByText('Go back to your recordings only?')).not.toBeOnTheScreen();
    expect(everyone()).toBeSelected();
    expect(call).not.toHaveBeenCalled();
  });

  it('a failure shows in the sheet and keeps the choice', async () => {
    await show(readyPage(named), (fake) => fake.failNext('ownOnly', 'offline'));
    await fireEvent.press(await screen.findByRole('radio', { name: 'My recordings only' }));

    await fireEvent.press(goBack());

    expect(
      await screen.findByText("Couldn't send. Check your connection and try again."),
    ).toBeOnTheScreen();
    expect(screen.getByText('Go back to your recordings only?')).toBeOnTheScreen();
    expect(everyone()).toBeSelected();
  });

  it('a double tap sends once', async () => {
    const { voiceProfile } = await show(readyPage(named));
    let finish: (page: VoiceProfilePage) => void = () => undefined;
    const call = jest.spyOn(voiceProfile, 'ownOnly').mockImplementation(
      () =>
        new Promise<VoiceProfilePage>((resolve) => {
          finish = resolve;
        }),
    );
    await fireEvent.press(await screen.findByRole('radio', { name: 'My recordings only' }));

    await fireEvent.press(goBack());
    await fireEvent.press(goBack());

    expect(call).toHaveBeenCalledTimes(1);
    await act(async () => finish(readyPage(sharedOwn)));
  });
});

describe('Delete with a name standing', () => {
  const named = { ...sharedEveryone, named: sharedNamed };
  const deleteRow = () => screen.findByLabelText(/^Delete my voice profile/);
  const confirm = () => screen.getByRole('button', { name: 'Delete' });

  it('offers the tick in a sheet instead of the native alert', async () => {
    const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
    await show(readyPage(named));

    await fireEvent.press(await deleteRow());

    expect(alert).not.toHaveBeenCalled();
    expect(screen.getByText('Delete your voice profile?')).toBeOnTheScreen();
    expect(screen.getByRole('checkbox', { name: sharedNamed.removeLabel })).not.toBeChecked();
    expect(screen.getByText(/Deletes it from the server now/)).toBeOnTheScreen();
  });

  it.each([false, true])('with the tick %s sends removeNames and syncs', async (tick) => {
    const { voiceProfile, syncs } = await show(readyPage(named));
    await fireEvent.press(await deleteRow());
    if (tick) await fireEvent.press(screen.getByRole('checkbox'));
    voiceProfile.pageResult = readyPage(null, 'voice-profile-page-none.json');

    await fireEvent.press(confirm());

    expect(await screen.findByLabelText('Create my voice profile')).toBeOnTheScreen();
    expect(voiceProfile.removeNames).toEqual([tick]);
    expect(syncs).toEqual(['sync']);
  });

  it('Cancel deletes nothing', async () => {
    const { voiceProfile } = await show(readyPage(named));
    const remove = jest.spyOn(voiceProfile, 'remove');
    await fireEvent.press(await deleteRow());

    await fireEvent.press(screen.getByRole('button', { name: 'Cancel' }));

    expect(remove).not.toHaveBeenCalled();
    expect(screen.queryByText('Delete your voice profile?')).not.toBeOnTheScreen();
  });

  it('a failure shows in the sheet and the profile stays', async () => {
    const { syncs } = await show(readyPage(named), (fake) => fake.failNext('remove', 'offline'));
    await fireEvent.press(await deleteRow());

    await fireEvent.press(confirm());

    expect(
      await screen.findByText("Couldn't send. Check your connection and try again."),
    ).toBeOnTheScreen();
    expect(screen.getByText('Where it is')).toBeOnTheScreen();
    expect(syncs).toEqual([]);
  });

  it('without a name standing still uses the native alert', async () => {
    const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
    await show(readyPage({ ...sharedEveryone, named: null }));

    await fireEvent.press(await deleteRow());

    expect(alert).toHaveBeenCalledTimes(1);
    expect(screen.queryByText('Delete your voice profile?')).not.toBeOnTheScreen();
  });
});
