import { render, screen } from '@testing-library/react-native';
import { languages } from '../../core/languages/languages';
import { createFakeModelStore } from '../../core/transcribe/fakeTranscribe';
import type { ModelStore } from '../../core/transcribe/ModelStore';
import { ServicesProvider } from '../../services/ServicesProvider';
import { useCloudSpeech, WhatLeavesPanel } from './WhatLeavesPanel';

const openRouter = {
  id: 'openrouter-whisper-large-v3',
  name: 'Whisper large v3 on OpenRouter',
  shortName: 'Whisper large v3',
  sizeLabel: 'Cloud',
  engine: 'openrouter' as const,
  remoteModel: 'openai/whisper-large-v3',
  languages: languages.map((language) => language.code),
};

const server = {
  id: 'server-transcription',
  name: "Your server's speech model",
  shortName: 'Your server',
  sizeLabel: 'Server',
  engine: 'server' as const,
  languages: languages.map((language) => language.code),
};

// The store with both cloud models listed, and the one named selected (none: the downloaded model stays).
function storeOn(selected: 'openrouter' | 'server' | null): ModelStore {
  const base = createFakeModelStore();
  const chosen = selected === 'openrouter' ? openRouter : selected === 'server' ? server : null;
  return {
    ...base,
    catalog: () => [...base.catalog(), openRouter, server],
    selectedId: () => chosen?.id ?? base.selectedId(),
  };
}

// Placed as the app places it: the model is read in the parent and handed down.
function Placed() {
  return <WhatLeavesPanel cloud={useCloudSpeech()} />;
}

const renderPanel = (models: ModelStore) =>
  render(
    <ServicesProvider overrides={{ models }}>
      <Placed />
    </ServicesProvider>,
  );

describe('WhatLeavesPanel', () => {
  it('says transcribing stays on the phone with a downloaded model', async () => {
    await renderPanel(storeOn(null));
    expect(screen.getByText('• Transcribing')).toBeOnTheScreen();
    expect(screen.queryByTestId('what-leaves-openrouter')).not.toBeOnTheScreen();
  });

  it('says the audio goes to OpenRouter when that is the speech model', async () => {
    await renderPanel(storeOn('openrouter'));
    expect(screen.queryByText('• Transcribing')).not.toBeOnTheScreen();
    expect(screen.getByText('• Your OpenRouter key')).toBeOnTheScreen();
    expect(screen.getByTestId('what-leaves-openrouter')).toHaveTextContent(
      /audio also goes to OpenRouter/,
    );
  });

  it('says the audio goes to the server and on to its provider when that is the speech model', async () => {
    await renderPanel(storeOn('server'));
    expect(screen.queryByText('• Transcribing')).not.toBeOnTheScreen();
    expect(screen.getByText('• Audio, to be transcribed')).toBeOnTheScreen();
    expect(screen.getByText('• Audio files, if off below')).toBeOnTheScreen();
    expect(screen.queryByTestId('what-leaves-openrouter')).not.toBeOnTheScreen();
    expect(screen.getByTestId('what-leaves-server')).toHaveTextContent(
      /goes to your server and on to the speech provider your admin picked/,
    );
  });

  it('WhatLeavesPanel_ListsPhoneAndAppDetails', async () => {
    await renderPanel(storeOn(null));

    expect(await screen.findByText('• Phone and app details')).toBeOnTheScreen();
    // The sentence that explains it lives in the sheet only.
    expect(screen.queryByText(/With each transcript/)).toBeNull();
  });
});
