import { render, screen } from '@testing-library/react-native';
import { createFakeAiApi } from '../../../core/ai/fakeAiApi';
import { ApiFailure } from '../../../core/upload/RecordingsApi';
import { ServicesProvider } from '../../../services/ServicesProvider';
import { AiServerSection } from './AiServerSection';

async function setup(prepare?: (ai: ReturnType<typeof createFakeAiApi>) => void) {
  const ai = createFakeAiApi();
  prepare?.(ai);
  await render(
    <ServicesProvider overrides={{ ai }}>
      <AiServerSection />
    </ServicesProvider>,
  );
  return ai;
}

describe('AI on your server', () => {
  it('ShouldShowEachTaskWithWhere', async () => {
    await setup();
    expect(await screen.findByText('Summary')).toBeOnTheScreen();
    expect(screen.getByText('Claude Haiku 5.5 · OpenRouter')).toBeOnTheScreen();
    expect(screen.getByText('Cloud')).toBeOnTheScreen();
    expect(screen.getByText('Clean-up')).toBeOnTheScreen();
    expect(screen.getByText('qwen3:14b · Office GPU')).toBeOnTheScreen();
    expect(screen.getByText('Local')).toBeOnTheScreen();
    expect(
      screen.getByText(/Audio never goes to an LLM\. Change models on the web, in Settings › AI\./),
    ).toBeOnTheScreen();
  });

  it('NotSetUp_ShouldSaySo', async () => {
    await setup((ai) => {
      ai.getAiSettings = async () => ({
        isAdmin: false,
        notSetUp: true,
        notSetUpNote: 'Ask an admin to add a provider.',
        lockedByEnvironment: false,
        privacyNote: 'No task has a model yet, so no transcript text is sent anywhere.',
        denyDataCollection: true,
        denyDataCollectionNote: '',
        providers: [],
        tasks: [],
      });
    });
    expect(await screen.findByText("AI isn't set up on your server")).toBeOnTheScreen();
    expect(screen.queryByText('Cloud')).not.toBeOnTheScreen();
  });

  it('LoadError_ShouldSaySo', async () => {
    await setup((ai) => ai.failWith('getAiSettings', new ApiFailure('offline')));
    expect(await screen.findByText(/Couldn't load the AI settings/)).toBeOnTheScreen();
  });
});
