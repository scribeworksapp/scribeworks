import { render, screen } from '@testing-library/react-native';
import { ServicesProvider } from '../../services/ServicesProvider';
import { SettingsScreen } from './SettingsScreen';

jest.mock('expo-router', () => ({
  useRouter: () => ({ push: jest.fn(), back: jest.fn() }),
  useIsFocused: () => true,
  useFocusEffect: jest.fn(),
}));

describe('SettingsScreen', () => {
  it('ShouldRenderTheAiOnYourServerSection', async () => {
    await render(
      <ServicesProvider overrides={{}}>
        <SettingsScreen />
      </ServicesProvider>,
    );

    expect(screen.getByTestId('ai-server-section')).toBeOnTheScreen();
  });
});
