import { render, screen } from '@testing-library/react-native';
import { languages } from '../../core/languages/languages';
import { createFakeModelStore } from '../../core/transcribe/fakeTranscribe';
import type { ModelStore } from '../../core/transcribe/ModelStore';
import { ServicesProvider } from '../../services/ServicesProvider';
import { useOpenRouterSelected, WhatLeavesPanel } from './WhatLeavesPanel';

function storeOn(selectCloud: boolean): ModelStore {
  const base = createFakeModelStore();
  const cloud = {
    id: 'openrouter-whisper-large-v3',
    name: 'Whisper large v3 on OpenRouter',
    shortName: 'Whisper large v3',
    sizeLabel: 'Cloud',
    engine: 'openrouter' as const,
    remoteModel: 'openai/whisper-large-v3',
    languages: languages.map((language) => language.code),
  };
  return {
    ...base,
    catalog: () => [...base.catalog(), cloud],
    selectedId: () => (selectCloud ? cloud.id : base.selectedId()),
  };
}

// Placed as the app places it: the model is read in the parent and handed down.
function Placed() {
  return <WhatLeavesPanel openRouter={useOpenRouterSelected()} />;
}

const renderPanel = (models: ModelStore) =>
  render(
    <ServicesProvider overrides={{ models }}>
      <Placed />
    </ServicesProvider>,
  );

describe('WhatLeavesPanel', () => {
  it('says transcribing stays on the phone with a downloaded model', async () => {
    await renderPanel(storeOn(false));
    expect(screen.getByText('• Transcribing')).toBeOnTheScreen();
    expect(screen.queryByTestId('what-leaves-openrouter')).not.toBeOnTheScreen();
  });

  it('says the audio goes to OpenRouter when that is the speech model', async () => {
    await renderPanel(storeOn(true));
    expect(screen.queryByText('• Transcribing')).not.toBeOnTheScreen();
    expect(screen.getByText('• Your OpenRouter key')).toBeOnTheScreen();
    expect(screen.getByTestId('what-leaves-openrouter')).toHaveTextContent(
      /audio also goes to OpenRouter/,
    );
  });
});
