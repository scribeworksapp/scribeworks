import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react-native';
import { Alert, Linking, StyleSheet } from 'react-native';
import { createFakeVoiceProfileApi } from '../../core/voice/fakeVoiceProfileApi';
import type { FakeVoiceProfileApi } from '../../core/voice/fakeVoiceProfileApi';
import type { VoiceProfilePage } from '../../core/voice/types';
import { ServicesProvider } from '../../services/ServicesProvider';
import { lightColors } from '../../theme';
import { golden } from '../../upload/goldenShape';
import type { ConsentSheetProps } from './ConsentSheet';
import { VoiceProfileScreen } from './VoiceProfileScreen';

const mockPush = jest.fn();
// This testing library has no UNSAFE_getByType, so the sheet is swapped for a host element that keeps its props.
let sheetProps: ConsentSheetProps | null = null;

jest.mock('./ConsentSheet', () => ({
  ConsentSheet: (props: ConsentSheetProps) => {
    const { View } = jest.requireActual('react-native');
    sheetProps = props;
    return <View testID="consent-sheet" />;
  },
}));

beforeEach(() => {
  sheetProps = null;
  mockPush.mockClear();
  jest.restoreAllMocks();
});

jest.mock('expo-router', () => ({
  useRouter: () => ({ push: mockPush }),
}));

function page(file: string, change: Partial<VoiceProfilePage> = {}): VoiceProfilePage {
  return { ...(golden(`voice-profiles/${file}`) as VoiceProfilePage), ...change };
}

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

function chosenButton(alert: jest.SpyInstance, text: string) {
  const buttons = alert.mock.calls[0][2] as { text: string; onPress?: () => void }[];
  return buttons.find((b) => b.text === text);
}

const ready = () => page('voice-profile-page-ready.json');

describe('VoiceProfileScreen', () => {
  it('ready lists This phone first, then the server, then other phones', async () => {
    await show(ready());
    await screen.findByText('Where it is');

    const tree = JSON.stringify(screen.toJSON());
    const at = ['This phone', 'This server', 'Galaxy Tab', 'iPhone 15'].map((t) =>
      tree.indexOf(`"${t}"`),
    );
    expect(at.every((i) => i >= 0)).toBe(true);
    expect(at).toEqual([...at].sort((a, b) => a - b));
    expect(screen.getByText('Pixel 9 · Synced 2 min ago')).toBeOnTheScreen();
    expect(screen.getByText('scribe.example.com')).toBeOnTheScreen();
    expect(screen.getByText('On')).toBeOnTheScreen();
  });

  it("ready shows each place's stateLabel", async () => {
    await show(ready());
    await screen.findByText('Where it is');

    expect(screen.getAllByText('Has it')).toHaveLength(2);
    expect(screen.getByText('Gets it at next sync')).toBeOnTheScreen();
    expect(screen.getByText('Removes it at next sync')).toBeOnTheScreen();
  });

  it('ready shows made, how, consent and expires labels', async () => {
    const { profile } = ready();
    await show(ready());
    await screen.findByText('Where it is');

    expect(screen.getByText(profile!.madeLabel)).toBeOnTheScreen();
    expect(screen.getByText(profile!.howLabel)).toBeOnTheScreen();
    expect(screen.getByText(profile!.consentLabel)).toBeOnTheScreen();
    expect(
      screen.getByText(
        "Deleted on 6 Dec 2027 if you don't sign in before then. Kept in this phone's secure storage, and removed when you sign out, after 30 days without a sync, or if you reinstall the app.",
      ),
    ).toBeOnTheScreen();
  });

  it('the consent sheet sits beside the scroller, not inside it', async () => {
    await show(page('voice-profile-page-none.json'));

    await fireEvent.press(await screen.findByLabelText('Create my voice profile'));

    expect(screen.getByTestId('consent-sheet')).toBeOnTheScreen();
    expect(
      within(screen.getByTestId('voice-profile-screen')).queryByTestId('consent-sheet'),
    ).not.toBeOnTheScreen();
  });

  it('none: Create opens the consent sheet', async () => {
    await show(page('voice-profile-page-none.json'));

    await fireEvent.press(await screen.findByLabelText('Create my voice profile'));

    expect(screen.getByTestId('consent-sheet')).toBeOnTheScreen();
    expect(sheetProps?.consent.title).toBe('Create your voice profile');
  });

  it('none: the law and policy links open their URLs', async () => {
    const open = jest.spyOn(Linking, 'openURL').mockResolvedValue();
    const none = page('voice-profile-page-none.json');
    await show({
      ...none,
      consent: { ...none.consent, policyUrl: 'https://scribe.example.com/retention-policy' },
    });

    await fireEvent.press(await screen.findByText('Voice profiles and the law'));
    await fireEvent.press(screen.getByText('Retention policy of this server'));

    expect(open).toHaveBeenNthCalledWith(1, none.consent.lawUrl);
    expect(open).toHaveBeenNthCalledWith(2, 'https://scribe.example.com/retention-policy');
  });

  it('off shows offLabel and no Create', async () => {
    const off = page('voice-profile-page-off.json');
    await show(off);

    expect(await screen.findByText(off.offLabel!)).toBeOnTheScreen();
    expect(screen.queryByLabelText('Create my voice profile')).not.toBeOnTheScreen();
    expect(screen.queryByText('Your voice profile was deleted')).not.toBeOnTheScreen();
  });

  it('off after a switch-off shows the deleted card', async () => {
    await show(
      page('voice-profile-page-off.json', {
        deletedLabel:
          "Your server's admin turned voice profiles off on 8 Dec 2026, which deleted every voice print.",
      }),
    );

    expect(await screen.findByText('Your voice profile was deleted')).toBeOnTheScreen();
    expect(
      screen.getByText(
        "Your server's admin turned voice profiles off on 8 Dec 2026, which deleted every voice print.",
      ),
    ).toBeOnTheScreen();
  });

  it('needs_remake: Make it again opens the consent sheet', async () => {
    const remake = page('voice-profile-page-needs-remake.json');
    await show(remake);
    expect(await screen.findByText(remake.remakeLabel!)).toBeOnTheScreen();

    expect(screen.getByText('Make your profile again')).toBeOnTheScreen();
    await fireEvent.press(screen.getByLabelText('Make it again'));

    expect(screen.getByTestId('consent-sheet')).toBeOnTheScreen();
  });

  it('needs_consent: Review and sign again opens the consent sheet', async () => {
    const again = page('voice-profile-page-needs-consent.json');
    await show(again);
    expect(await screen.findByText(again.reconsentLabel!)).toBeOnTheScreen();

    await fireEvent.press(screen.getByLabelText('Review and sign again'));

    expect(screen.getByTestId('consent-sheet')).toBeOnTheScreen();
  });

  it('needs_consent: says where it is, and that the server copy waits for the signature', async () => {
    await show(page('voice-profile-page-needs-consent.json'));
    await screen.findByText('Where it is');

    expect(screen.getByText('This server')).toBeOnTheScreen();
    expect(screen.getByText('not used until you sign')).toBeOnTheScreen();
    expect(screen.getByText('Pixel 9 · Synced 2 days ago')).toBeOnTheScreen();
    expect(screen.getByText('Removes it at next sync')).toBeOnTheScreen();
  });

  it('a place pill is green only for Has it', async () => {
    await show(ready());
    await screen.findByText('Where it is');
    const colour = (text: string) =>
      StyleSheet.flatten(screen.getAllByText(text)[0].props.style).color;

    expect(colour('Has it')).toBe(lightColors.ok);
    expect(colour('Gets it at next sync')).toBe(lightColors.wait);
    expect(colour('Removes it at next sync')).toBe(lightColors.wait);
  });

  it('Make it again in the actions opens the consent sheet', async () => {
    await show(ready());

    await fireEvent.press(
      await screen.findByLabelText('Make it again, Read the three parts again'),
    );

    expect(screen.getByTestId('consent-sheet')).toBeOnTheScreen();
  });

  it('agreeing pushes /voice-profile-read with the consentId', async () => {
    await show(page('voice-profile-page-none.json'));
    await fireEvent.press(await screen.findByLabelText('Create my voice profile'));

    await act(async () => sheetProps?.onAgreed('c-1'));

    expect(mockPush).toHaveBeenCalledWith('/voice-profile-read?consentId=c-1');
    expect(screen.queryByTestId('consent-sheet')).not.toBeOnTheScreen();
  });

  it('Test it pushes /voice-profile-read with no consentId', async () => {
    await show(ready());

    await fireEvent.press(await screen.findByLabelText(/^Test it/));

    expect(mockPush).toHaveBeenCalledWith('/voice-profile-read');
  });

  it('delete asks first and Cancel calls nothing', async () => {
    const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
    const { voiceProfile } = await show(ready());
    const remove = jest.spyOn(voiceProfile, 'remove');

    await fireEvent.press(await screen.findByLabelText(/^Delete my voice profile/));
    await act(async () => chosenButton(alert, 'Cancel')?.onPress?.());

    expect(alert).toHaveBeenCalledTimes(1);
    expect(remove).not.toHaveBeenCalled();
  });

  it('delete asks with the native alert', async () => {
    const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
    const { voiceProfile } = await show(ready());
    const remove = jest.spyOn(voiceProfile, 'remove');

    await fireEvent.press(await screen.findByRole('button', { name: /^Delete my voice profile/ }));

    expect(alert).toHaveBeenCalledWith(
      'Delete your voice profile?',
      expect.any(String),
      expect.arrayContaining([expect.objectContaining({ text: 'Delete', style: 'destructive' })]),
    );
    expect(remove).not.toHaveBeenCalled();
  });

  it('delete confirm calls remove', async () => {
    const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
    const { voiceProfile, syncs } = await show(ready());
    const remove = jest.spyOn(voiceProfile, 'remove');
    await fireEvent.press(await screen.findByLabelText(/^Delete my voice profile/));

    voiceProfile.pageResult = page('voice-profile-page-none.json');
    await act(async () => chosenButton(alert, 'Delete')?.onPress?.());

    expect(remove).toHaveBeenCalledTimes(1);
    expect(syncs).toEqual(['sync']);
    expect(await screen.findByLabelText('Create my voice profile')).toBeOnTheScreen();
  });

  it('Delete is busy while remove runs and ignores a second tap', async () => {
    const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
    const { voiceProfile } = await show(ready());
    let finish: (value: VoiceProfilePage) => void = () => undefined;
    const remove = jest.spyOn(voiceProfile, 'remove').mockImplementation(
      () =>
        new Promise<VoiceProfilePage>((resolve) => {
          finish = resolve;
        }),
    );
    await fireEvent.press(await screen.findByLabelText(/^Delete my voice profile/));
    await act(async () => chosenButton(alert, 'Delete')?.onPress?.());

    const button = screen.getByRole('button', { name: /^Delete my voice profile/ });
    expect(button).toBeBusy();
    await fireEvent.press(button);
    await act(async () => chosenButton(alert, 'Delete')?.onPress?.());
    expect(alert).toHaveBeenCalledTimes(1);
    expect(remove).toHaveBeenCalledTimes(1);

    await act(async () => finish(page('voice-profile-page-none.json')));
  });

  it('the delete question counts only phones holding a copy', async () => {
    const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
    await show(ready());

    await fireEvent.press(await screen.findByLabelText(/^Delete my voice profile/));

    expect(alert.mock.calls[0][1]).toBe(
      'Deletes it from the server now and from your 2 phones at their next sync. Names already in transcripts stay.',
    );
  });

  it('a failed delete keeps the profile with its line', async () => {
    const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
    const { voiceProfile } = await show(ready());
    await fireEvent.press(await screen.findByLabelText(/^Delete my voice profile/));

    voiceProfile.failNext('remove', 'offline');
    await act(async () => chosenButton(alert, 'Delete')?.onPress?.());

    expect(await screen.findByText('No connection to the server')).toBeOnTheScreen();
    expect(screen.getByText('Where it is')).toBeOnTheScreen();
    expect(screen.getByLabelText(/^Delete my voice profile/)).toBeOnTheScreen();
  });

  it('a failed load offers Try again, which reloads', async () => {
    const { voiceProfile } = await show(ready(), (fake) => fake.failNext('page', 'offline'));
    expect(await screen.findByText('No connection to the server')).toBeOnTheScreen();

    await fireEvent.press(screen.getByLabelText('Try again'));

    await waitFor(() => expect(screen.getByText('Where it is')).toBeOnTheScreen());
    expect(voiceProfile.pageResult.state).toBe('ready');
    expect(screen.queryByText('No connection to the server')).not.toBeOnTheScreen();
  });

  it('ready shows no number score', async () => {
    await show(ready());
    await screen.findByText('Where it is');

    // Style numbers and chromeText's maxFontSizeMultiplier (1.2) are not the person's text.
    const text = JSON.stringify(screen.toJSON(), (key, value: unknown) =>
      key === 'style' || key === 'maxFontSizeMultiplier' ? undefined : value,
    );

    expect(text).not.toMatch(/%/);
    expect(text).not.toMatch(/\d\.\d/);
  });

  it('VoiceProfileScreen shows the newer-version line for an unknown state', async () => {
    await show(page('voice-profile-page-ready.json', { state: 'unknown' }));

    expect(await screen.findByText('This needs a newer version of the app.')).toBeOnTheScreen();
    expect(screen.queryByText('Test it')).not.toBeOnTheScreen();
    expect(screen.queryByText('Delete my voice profile')).not.toBeOnTheScreen();
    expect(screen.queryByText('Make it again')).not.toBeOnTheScreen();
  });
});
