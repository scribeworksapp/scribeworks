import { renderRouter, screen } from 'expo-router/testing-library';
import TabsLayout from '../app/(tabs)/_layout';
import IndexTab from '../app/(tabs)/index';
import SettingsTab from '../app/(tabs)/settings';
import SourcesTab from '../app/(tabs)/sources';

// The tab bar, rendered from (tabs)/_layout.tsx with its three tab routes and without the root layout.
describe('tabs', () => {
  it('Recordings, Sources, Settings', async () => {
    await renderRouter({
      '(tabs)/_layout': TabsLayout,
      '(tabs)/index': IndexTab,
      '(tabs)/sources': SourcesTab,
      '(tabs)/settings': SettingsTab,
    });

    // The tab bar labels each tab button "<Title>, tab, <n> of 3", so a screen heading never matches.
    expect(await screen.findByLabelText(/^Recordings, tab/)).toBeOnTheScreen();
    expect(screen.getByLabelText(/^Sources, tab/)).toBeOnTheScreen();
    expect(screen.getByLabelText(/^Settings, tab/)).toBeOnTheScreen();
  });
});
