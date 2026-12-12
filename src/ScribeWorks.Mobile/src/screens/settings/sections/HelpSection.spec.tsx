import { fireEvent, render, screen } from '@testing-library/react-native';
import { Linking } from 'react-native';
import { HelpSection } from './HelpSection';

jest.mock('expo-constants', () => ({
  __esModule: true,
  default: { expoConfig: { version: '0.0.31' }, nativeBuildVersion: '12' },
}));

describe('HelpSection', () => {
  let open: jest.SpyInstance;
  beforeEach(() => {
    open = jest.spyOn(Linking, 'openURL').mockResolvedValue();
  });
  afterEach(() => open.mockRestore());

  it('GuidesAndFeedbackOpenTheirPages', async () => {
    await render(<HelpSection />);
    await fireEvent.press(screen.getByRole('button', { name: /^Guides/ }));
    expect(open).toHaveBeenLastCalledWith('https://docs.scribeworks.app');

    await fireEvent.press(screen.getByRole('button', { name: /^Send feedback/ }));
    const url = new URL(String(open.mock.calls.at(-1)?.[0]));
    expect(`${url.origin}${url.pathname}`).toBe(
      'https://github.com/scribeworksapp/scribeworks/issues/new',
    );
    expect(url.searchParams.get('body')).toContain('App version: 0.0.31 (12)');
  });
});
