import { render, screen } from '@testing-library/react-native';
import type { ReactNode } from 'react';
import { createFakeServerTranscriptionSettings } from '../../core/transcription/fakeServerTranscriptionSettings';
import { fakeOptions, fakeOptionsOff } from '../../core/transcription/fakeTranscriptionApi';
import type {
  SpeechModelOption,
  TranscriptionOptions,
} from '../../core/transcription/TranscriptionApi';
import type { TranscriptionOptionsStore } from '../../core/transcription/TranscriptionOptionsStore';
import { ServicesProvider } from '../../services/ServicesProvider';
import { WhatLeavesPanel, whatLeavesTestIds } from './WhatLeavesPanel';

describe('WhatLeavesPanel', () => {
  it('WhatLeavesPanel_ListsPhoneAndAppDetails', async () => {
    await render(<WhatLeavesPanel />);

    expect(await screen.findByText('• Phone and app details')).toBeOnTheScreen();
    // The sentence that explains it lives in the sheet only.
    expect(screen.queryByText(/With each transcript/)).toBeNull();
  });
});

describe('WhatLeavesPanel while the server transcribes', () => {
  const local = fakeOptions.models[0];
  const cloud = fakeOptions.models[1];
  const withModels = (models: SpeechModelOption[], defaultRef: string | null) => ({
    ...fakeOptions,
    models,
    defaultRef,
  });

  function renderPanel(
    options: TranscriptionOptions | null,
    setting: { on: boolean; model?: string | null },
  ) {
    const store: TranscriptionOptionsStore = {
      get: () => options,
      ready: async () => undefined,
      subscribe: () => () => undefined,
      refresh: async () => undefined,
    };
    const wrapper = ({ children }: { children: ReactNode }) => (
      <ServicesProvider
        overrides={{
          serverTranscriptionSettings: createFakeServerTranscriptionSettings(setting),
          transcriptionOptions: store,
        }}
      >
        {children}
      </ServicesProvider>
    );
    return render(<WhatLeavesPanel />, { wrapper });
  }

  const phoneLists = async () => {
    expect(await screen.findByText('• Speech model')).toBeOnTheScreen();
    expect(screen.getByText('• Transcripts')).toBeOnTheScreen();
    expect(screen.queryByText('• Audio, to be transcribed')).toBeNull();
    expect(screen.queryByTestId(whatLeavesTestIds.cloudNotice)).toBeNull();
  };

  it('WhatLeavesPanel_ServerOff_ListsTheSamePhoneTranscription', async () => {
    await renderPanel(fakeOptions, { on: false });
    await phoneLists();
  });

  it('WhatLeavesPanel_ServerModel_SendsAudioToTheServerAndKeepsNothingElse', async () => {
    await renderPanel(fakeOptions, { on: true });

    expect(await screen.findByText('• Audio, to be transcribed')).toBeOnTheScreen();
    expect(screen.getByText('• Nothing else.')).toBeOnTheScreen();
    expect(screen.getByText('Transcribing happens on your server')).toBeOnTheScreen();
    expect(screen.queryByText('• Speech model')).toBeNull();
    expect(screen.queryByTestId(whatLeavesTestIds.cloudNotice)).toBeNull();
  });

  it.each([
    [false, 'Example Cloud (openrouter.ai) to be transcribed'],
    [
      true,
      'Example Cloud (openrouter.ai), which passes it to the company that runs the model, to be transcribed',
    ],
  ])('WhatLeavesPanel_CloudModel_NamesWhoGetsTheAudio (passes on: %s)', async (passesOn, who) => {
    const agreed = { ...cloud, needsConsent: false, providerName: 'Example Cloud', passesOn };
    await renderPanel(withModels([local, agreed], agreed.ref), { on: true, model: agreed.ref });

    expect(await screen.findByTestId(whatLeavesTestIds.cloudNotice)).toHaveTextContent(
      `Your server sends the audio to ${who}, because you picked a cloud model.`,
    );
  });

  it('WhatLeavesPanel_CloudModelWithNoProviderName_StillSaysTheAudioLeaves', async () => {
    const agreed = {
      ...cloud,
      needsConsent: false,
      providerName: null,
      providerHost: null,
      passesOn: false,
    };
    await renderPanel(withModels([local, agreed], agreed.ref), { on: true, model: agreed.ref });

    expect(await screen.findByTestId(whatLeavesTestIds.cloudNotice)).toHaveTextContent(
      'Your server sends the audio to a cloud provider to be transcribed, because you picked a cloud model.',
    );
  });

  it('WhatLeavesPanel_CloudModelNotAgreedTo_SaysNothingGoesToAProvider', async () => {
    // The picked model needs consent, so the phone asks for the server's own model.
    await renderPanel(fakeOptions, { on: true, model: cloud.ref });

    expect(await screen.findByText('• Audio, to be transcribed')).toBeOnTheScreen();
    expect(screen.queryByTestId(whatLeavesTestIds.cloudNotice)).toBeNull();
  });

  it('WhatLeavesPanel_OnButNothingUsable_SaysWhatItSaysWithTheServerOff', async () => {
    await renderPanel(withModels([cloud], null), { on: true });
    await phoneLists();
  });

  it('WhatLeavesPanel_OnButOptionsNotShown_SaysWhatItSaysWithTheServerOff', async () => {
    await renderPanel(fakeOptionsOff, { on: true });
    await phoneLists();
  });

  it('WhatLeavesPanel_OnButOptionsNotLoaded_SaysWhatItSaysWithTheServerOff', async () => {
    await renderPanel(null, { on: true });
    await phoneLists();
  });
});
