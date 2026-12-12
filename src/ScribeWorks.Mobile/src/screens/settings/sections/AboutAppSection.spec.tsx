import { fireEvent, render, screen } from '@testing-library/react-native';
import { Linking } from 'react-native';
import { AboutAppSection } from './AboutAppSection';

jest.mock('expo-constants', () => ({
  __esModule: true,
  default: { expoConfig: { version: '0.0.31' }, nativeBuildVersion: '12' },
}));

describe('AboutAppSection', () => {
  it('VersionShowsVersionAndBuild', async () => {
    await render(<AboutAppSection />);
    expect(screen.getByText('Version')).toBeOnTheScreen();
    expect(screen.getByText('0.0.31 (12)')).toBeOnTheScreen();
    expect(screen.queryByText(/up to date/i)).toBeNull();
  });

  it('OpenSourceLicencesOpensTheRepositoryLicence', async () => {
    const open = jest.spyOn(Linking, 'openURL').mockResolvedValue();
    await render(<AboutAppSection />);
    await fireEvent.press(screen.getByRole('button', { name: 'Open-source licences' }));
    expect(open).toHaveBeenCalledWith(
      'https://github.com/scribeworksapp/scribeworks/blob/main/LICENSE',
    );
    open.mockRestore();
  });
});
