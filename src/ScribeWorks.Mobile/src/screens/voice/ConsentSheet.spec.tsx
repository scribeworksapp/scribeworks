import { act, fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { Linking } from 'react-native';
import { createFakeVoiceProfileApi } from '../../core/voice/fakeVoiceProfileApi';
import type { ConsentRequest, VoiceConsentView } from '../../core/voice/types';
import { ServicesProvider } from '../../services/ServicesProvider';
import { golden, shapeDiff } from '../../upload/goldenShape';
import { ConsentSheet } from './ConsentSheet';

async function setup(over: Partial<VoiceConsentView> = {}) {
  const voiceProfile = createFakeVoiceProfileApi();
  const consent = { ...voiceProfile.pageResult.consent, ...over };
  const sent: ConsentRequest[] = [];
  const send = voiceProfile.consent;
  voiceProfile.consent = async (request) => {
    sent.push(request);
    return send(request);
  };
  const onAgreed = jest.fn();
  const onClose = jest.fn();
  const view = await render(
    <ServicesProvider overrides={{ voiceProfile }}>
      <ConsentSheet consent={consent} shared={null} onAgreed={onAgreed} onClose={onClose} />
    </ServicesProvider>,
  );
  return { voiceProfile, consent, sent, onAgreed, onClose, view };
}

const agreeLabel = 'Sign and create my profile';
const tickLabel = 'I agree to ScribeWorks making and keeping my voice print as described';
const signLabel = 'Type your full name to sign';

async function fill(name: string, tick = true) {
  if (tick) await fireEvent.press(screen.getByLabelText(tickLabel, { exact: true }));
  await fireEvent.changeText(screen.getByLabelText(signLabel, { exact: true }), name);
}

const agree = () => screen.getByRole('button', { name: agreeLabel });

describe('ConsentSheet', () => {
  it('keeps agree disabled until the tick and a non-blank name', async () => {
    await setup();
    expect(agree()).toBeDisabled();

    await fill('Lena Fischer', false);
    expect(agree()).toBeDisabled();

    await fill('   ', true);
    expect(agree()).toBeDisabled();

    await fill('Lena Fischer', false);
    expect(agree()).toBeEnabled();
  });

  it('sends version, agreed, the trimmed name, a locale and the phone name', async () => {
    const { sent } = await setup();
    await fill('  Lena Fischer  ');

    await fireEvent.press(agree());

    await waitFor(() => expect(sent).toHaveLength(1));
    expect(sent[0]).toEqual({
      version: '1',
      agreed: true,
      signedName: 'Lena Fischer',
      locale: Intl.DateTimeFormat().resolvedOptions().locale,
      client: 'Pixel 9',
    });
    expect(sent[0].locale).not.toBe('');
  });

  it('the request matches consent-request.json', async () => {
    const { sent } = await setup();
    await fill('Mara Okafor');

    await fireEvent.press(agree());

    await waitFor(() => expect(sent).toHaveLength(1));
    expect(shapeDiff(sent[0], golden('voice-profiles/consent-request.json'))).toEqual([]);
  });

  it('calls onAgreed with the returned consentId', async () => {
    const { onAgreed, voiceProfile } = await setup();
    await fill('Lena Fischer');

    await fireEvent.press(agree());

    await waitFor(() =>
      expect(onAgreed).toHaveBeenCalledWith(voiceProfile.consentResult.consentId),
    );
  });

  it('consent_incomplete shows its line and keeps what was typed', async () => {
    const { voiceProfile, onAgreed } = await setup();
    voiceProfile.failNext('consent', { code: 'consent_incomplete' });
    await fill('Lena Fischer');

    await fireEvent.press(agree());

    expect(await screen.findByText('Tick the box and type your name to sign.')).toBeOnTheScreen();
    expect(screen.getByLabelText(signLabel, { exact: true }).props.value).toBe('Lena Fischer');
    expect(screen.getByRole('checkbox', { name: tickLabel })).toBeChecked();
    expect(onAgreed).not.toHaveBeenCalled();
  });

  it('consent_outdated shows its line', async () => {
    const { voiceProfile, onAgreed } = await setup();
    voiceProfile.failNext('consent', { code: 'consent_outdated' });
    await fill('Lena Fischer');

    await fireEvent.press(agree());

    expect(
      await screen.findByText(
        'The consent text has changed. Close this and open it again to read the new text.',
      ),
    ).toBeOnTheScreen();
    expect(onAgreed).not.toHaveBeenCalled();
  });

  it('voice_profiles_off shows its line', async () => {
    const { voiceProfile, onAgreed } = await setup();
    voiceProfile.failNext('consent', { code: 'voice_profiles_off', status: 409 });
    await fill('Lena Fischer');

    await fireEvent.press(agree());

    expect(await screen.findByText('Voice profiles are off on this server.')).toBeOnTheScreen();
    expect(screen.queryByText(/409|voice_profiles_off/)).toBeNull();
    expect(onAgreed).not.toHaveBeenCalled();
  });

  it('offline shows its line', async () => {
    const { voiceProfile, onAgreed } = await setup();
    voiceProfile.failNext('consent', 'offline');
    await fill('Lena Fischer');

    await fireEvent.press(agree());

    expect(
      await screen.findByText("Couldn't send. Check your connection and try again."),
    ).toBeOnTheScreen();
    expect(onAgreed).not.toHaveBeenCalled();
  });

  it("any other failure shows Couldn't sign", async () => {
    const { voiceProfile, onAgreed } = await setup();
    voiceProfile.failNext('consent', { code: 'boom', status: 500 });
    await fill('Lena Fischer');

    await fireEvent.press(agree());

    expect(await screen.findByText("Couldn't sign. Try again.")).toBeOnTheScreen();
    expect(screen.queryByText(/boom|500/)).toBeNull();
    expect(onAgreed).not.toHaveBeenCalled();
  });

  it('a double tap while sending sends one request', async () => {
    const { voiceProfile, sent, onAgreed } = await setup();
    let release: () => void = () => undefined;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    const send = voiceProfile.consent;
    voiceProfile.consent = async (request) => {
      await gate;
      return send(request);
    };
    await fill('Lena Fischer');

    await fireEvent.press(agree());
    await fireEvent.press(agree());
    await act(async () => release());

    await waitFor(() => expect(onAgreed).toHaveBeenCalledTimes(1));
    expect(sent).toHaveLength(1);
  });

  it('Agree is busy and calls onAgreed once', async () => {
    const { voiceProfile, onAgreed } = await setup();
    let release: () => void = () => undefined;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    const send = voiceProfile.consent;
    voiceProfile.consent = async (request) => {
      await gate;
      return send(request);
    };
    await fill('Lena Fischer');

    await fireEvent.press(agree());
    expect(agree()).toBeBusy();
    await fireEvent.press(agree());
    await act(async () => release());

    await waitFor(() => expect(onAgreed).toHaveBeenCalledTimes(1));
    expect(onAgreed).toHaveBeenCalledWith(voiceProfile.consentResult.consentId);
  });

  it('Not now closes and sends nothing', async () => {
    const { sent, onClose, onAgreed } = await setup();

    await fireEvent.press(screen.getByRole('button', { name: 'Not now' }));

    expect(onClose).toHaveBeenCalledTimes(1);
    expect(sent).toHaveLength(0);
    expect(onAgreed).not.toHaveBeenCalled();
  });

  it('the law link opens lawUrl', async () => {
    const { consent } = await setup({ policyUrl: 'https://scribe.example.com/retention' });
    const open = jest.spyOn(Linking, 'openURL').mockResolvedValue(undefined);

    await fireEvent.press(screen.getByRole('link', { name: 'Voice profiles and the law' }));
    expect(open).toHaveBeenCalledWith(consent.lawUrl);

    await fireEvent.press(screen.getByRole('link', { name: 'Retention policy' }));
    expect(open).toHaveBeenCalledWith('https://scribe.example.com/retention');
  });

  it('hides the policy link when policyUrl is null', async () => {
    await setup({ policyUrl: null });

    expect(screen.getByRole('link', { name: 'Voice profiles and the law' })).toBeOnTheScreen();
    expect(screen.queryByRole('link', { name: 'Retention policy' })).toBeNull();
  });
});
