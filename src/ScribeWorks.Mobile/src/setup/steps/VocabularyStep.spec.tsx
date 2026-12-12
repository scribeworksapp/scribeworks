import { fireEvent, render, screen } from '@testing-library/react-native';
import { createFakeVocabularyStore } from '../../core/vocabulary/fakeVocabularyStore';
import { VocabularySection } from '../../screens/settings/sections/VocabularySection';
import { ServicesProvider } from '../../services/ServicesProvider';
import { ToastProvider } from '../../theme';
import { VocabularyStep } from './VocabularyStep';

const mockPush = jest.fn();
jest.mock('expo-router', () => ({
  useFocusEffect: jest.fn(),
  useRouter: () => ({ push: mockPush }),
}));

const vocabularyStore = createFakeVocabularyStore({
  stamp: 's',
  syncedAt: new Date().toISOString(),
  hotwords: [],
  counts: { all: 64, mine: 23, server: 41 },
  rows: [],
});

describe('VocabularyStep', () => {
  beforeEach(() => mockPush.mockClear());

  it('VocabularyStepShowsTheSection', async () => {
    const next = jest.fn();
    const skip = jest.fn();
    await render(
      <ToastProvider>
        <ServicesProvider overrides={{ vocabularyStore }}>
          <VocabularyStep mode="single" next={next} skip={skip} close={jest.fn()} />
        </ServicesProvider>
      </ToastProvider>,
    );
    expect(await screen.findByText('64 words')).toBeOnTheScreen();
    expect(screen.getByText('Names and terms to get right')).toBeOnTheScreen();
    expect(screen.getByText('Vocabulary')).toBeOnTheScreen();
    await fireEvent.press(screen.getByText('Skip'));
    expect(skip).toHaveBeenCalledTimes(1);
    await fireEvent.press(screen.getByText('Done'));
    expect(next).toHaveBeenCalledTimes(1);
  });

  it('VocabularyRowOpensTheTermsInBothPlaces', async () => {
    const wrap = (child: React.ReactNode) => (
      <ToastProvider>
        <ServicesProvider overrides={{ vocabularyStore }}>{child}</ServicesProvider>
      </ToastProvider>
    );
    await render(
      wrap(<VocabularyStep mode="single" next={jest.fn()} skip={jest.fn()} close={jest.fn()} />),
    );
    await screen.findByText('64 words');
    await fireEvent.press(screen.getByText('64 words'));
    expect(mockPush).toHaveBeenLastCalledWith('/vocabulary');
    await screen.unmount();
    await render(wrap(<VocabularySection />));
    await screen.findByText('64 words');
    await fireEvent.press(screen.getByText('64 words'));
    expect(mockPush).toHaveBeenLastCalledWith('/vocabulary');
    expect(mockPush).toHaveBeenCalledTimes(2);
  });
});
