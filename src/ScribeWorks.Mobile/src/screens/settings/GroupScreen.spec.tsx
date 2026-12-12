import { act, fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { ScrollView, View } from 'react-native';
import { ToastProvider } from '../../theme';
import { ServicesProvider } from '../../services/ServicesProvider';
import { GroupScreen } from './GroupScreen';

let mockParams: { group?: string; row?: string } = {};
const mockTitles: string[] = [];
jest.mock('expo-router', () => ({
  useRouter: () => ({ push: jest.fn(), back: jest.fn() }),
  useIsFocused: () => true,
  useFocusEffect: (effect: () => void | (() => void)) =>
    jest.requireActual('react').useEffect(effect, [effect]),
  useLocalSearchParams: () => mockParams,
  Stack: {
    Screen: ({ options }: { options: { title: string } }) => {
      mockTitles.push(options.title);
      return null;
    },
  },
}));

async function open(params: { group?: string; row?: string }) {
  mockParams = params;
  await render(
    <ToastProvider>
      <ServicesProvider overrides={{}}>
        <GroupScreen />
      </ServicesProvider>
    </ToastProvider>,
  );
}

describe('GroupScreen', () => {
  beforeEach(() => {
    mockTitles.length = 0;
    jest.spyOn(globalThis, 'fetch').mockResolvedValue(new Response(null, { status: 404 }));
  });
  afterEach(() => jest.restoreAllMocks());

  it('GroupScreenDrawsEachVisibleSectionUnderItsHeader', async () => {
    await open({ group: 'languages' });

    expect(screen.getByTestId('screen-settings-group')).toBeOnTheScreen();
    const headers = screen.getAllByRole('header').map((h) => h.props.children);
    expect(headers).toEqual(['LANGUAGES YOU RECORD IN', 'SPEECH MODEL', 'VOCABULARY']);
    expect(mockTitles).toContain('Languages & transcription');
    const tree = JSON.stringify(screen.toJSON());
    expect(tree.indexOf('section-settings-transcription')).toBeGreaterThan(-1);
  });

  it('GroupScreenHidesASectionWhoseUseVisibleIsFalse', async () => {
    await open({ group: 'account' });

    const headers = screen.getAllByRole('header').map((h) => h.props.children);
    expect(headers).toEqual(['YOUR ACCOUNT']);
  });

  it('draws a group whose one section has no header without a header', async () => {
    await open({ group: 'speakers' });

    expect(screen.queryAllByRole('header')).toEqual([]);
  });

  it('GroupScreenScrollsToTheRowParam', async () => {
    jest
      .spyOn(View.prototype as unknown as { measureLayout: () => void }, 'measureLayout')
      .mockImplementation(((_to: unknown, onSuccess: (x: number, y: number) => void) =>
        onSuccess(0, 340)) as never);
    const scrollTo = jest.spyOn(ScrollView.prototype, 'scrollTo').mockImplementation(() => {});

    await open({ group: 'processing', row: 'upload-storage.mobile-data' });
    // Lay out the row's anchor (the nearest ancestor with an onLayout), then the content grows.
    let node = (await screen.findByText('Use mobile data')).parent;
    while (node && !node.props.onLayout) node = node.parent;
    await act(async () => {
      node?.props.onLayout({ nativeEvent: { layout: { x: 0, y: 0, width: 1, height: 1 } } });
    });
    await fireEvent(screen.getByTestId('screen-settings-group'), 'contentSizeChange', 360, 900);

    await waitFor(() => expect(scrollTo).toHaveBeenCalledWith({ y: 340, animated: false }));
    expect(scrollTo).toHaveBeenCalledTimes(1);
  });

  it('draws nothing for a group that does not exist', async () => {
    await open({ group: 'nope' });

    expect(screen.queryByTestId('screen-settings-group')).toBeNull();
  });
});
