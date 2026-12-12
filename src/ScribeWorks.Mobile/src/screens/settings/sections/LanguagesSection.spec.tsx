import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { createFakeModelStore } from '../../../core/transcribe/fakeTranscribe';
import { ToastProvider } from '../../../theme';
import { ServicesProvider } from '../../../services/ServicesProvider';
import { LanguagesSection } from './LanguagesSection';

const renderSection = (models: ReturnType<typeof createFakeModelStore>) =>
  render(
    <ToastProvider>
      <ServicesProvider overrides={{ models }}>
        <LanguagesSection />
      </ServicesProvider>
    </ToastProvider>,
  );

describe('transcription settings', () => {
  it('language picker only for Whisper', async () => {
    const models = createFakeModelStore();
    await renderSection(models);
    expect(screen.getByText('Language')).toBeOnTheScreen();
    expect(screen.getByText('Detect')).toBeOnTheScreen();

    await act(async () => {
      await models.select('parakeet-tdt-0.6b-int8');
    });
    expect(screen.queryByText('Language')).not.toBeOnTheScreen();
    expect(screen.queryByTestId('section-settings-languages')).not.toBeOnTheScreen();
  });

  it('picks a language', async () => {
    const models = createFakeModelStore();
    await renderSection(models);
    await fireEvent.press(screen.getByText('Language'));
    await fireEvent.press(screen.getByText('Thai'));
    expect(models.language()).toBe('th');
  });

  it('opens the language picker on press, marks the current option and closes on pick', async () => {
    const models = createFakeModelStore();
    await renderSection(models);
    expect(screen.queryAllByRole('radio')).toHaveLength(0);
    await fireEvent.press(screen.getByText('Language'));
    expect(screen.getAllByRole('radio').length).toBeGreaterThan(1);
    expect(screen.getByRole('radio', { name: 'Detect', selected: true })).toBeOnTheScreen();
    await fireEvent.press(screen.getByRole('radio', { name: 'Thai' }));
    expect(screen.queryAllByRole('radio')).toHaveLength(0);
    expect(screen.getByText('Thai')).toBeOnTheScreen();
  });
});
