import { render } from '@testing-library/react-native';
import { SystemBars } from './SystemBars';

const mockNavigationBar = jest.fn<null, [{ style: string }]>(() => null);
let mockScheme: 'light' | 'dark' = 'light';
jest.mock('expo-navigation-bar', () => ({
  NavigationBar: (props: { style: string }) => mockNavigationBar(props),
}));
jest.mock('../theme', () => ({ useTheme: () => ({ scheme: mockScheme }) }));

describe('SystemBars', () => {
  beforeEach(() => mockNavigationBar.mockClear());

  it('SystemBars: the navigation bar is dark in dark mode (SCR-1202)', async () => {
    mockScheme = 'dark';
    await render(<SystemBars />);
    expect(mockNavigationBar).toHaveBeenLastCalledWith({ style: 'dark' });
  });

  it('SystemBars: the navigation bar is light in light mode', async () => {
    mockScheme = 'light';
    await render(<SystemBars />);
    expect(mockNavigationBar).toHaveBeenLastCalledWith({ style: 'light' });
  });
});
