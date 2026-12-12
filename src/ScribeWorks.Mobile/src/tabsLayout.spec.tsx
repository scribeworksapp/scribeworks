import { renderRouter, screen, within } from 'expo-router/testing-library';
import { StyleSheet } from 'react-native';
import * as safeArea from 'react-native-safe-area-context';
import TabsLayout from '../app/(tabs)/_layout';
import IndexTab from '../app/(tabs)/index';
import SettingsTab from '../app/(tabs)/settings';
import SourcesTab from '../app/(tabs)/sources';
import { screenTestIds } from './screens/screenTestIds';

// Records the screenOptions the layout hands the Tabs navigator, so a spec can read the animation and the bar height.
const mockTabOptions: unknown[] = [];
jest.mock('expo-router', () => {
  const actual = jest.requireActual('expo-router');
  const Tabs = Object.assign((props: { screenOptions: unknown }) => {
    mockTabOptions.push(props.screenOptions);
    return <actual.Tabs {...props} />;
  }, actual.Tabs);
  return { ...actual, Tabs };
});

let mockNeedsAction = false;
jest.mock('./settings/registry', () => {
  const actual = jest.requireActual('./settings/registry');
  return {
    ...actual,
    settingsGroups: actual.settingsGroups.map((g: { id: string }) => ({
      ...g,
      useSummary: () => ({ text: '', needsAction: mockNeedsAction && g.id === 'recording' }),
    })),
  };
});

const routes = {
  '(tabs)/_layout': TabsLayout,
  '(tabs)/index': IndexTab,
  '(tabs)/sources': SourcesTab,
  '(tabs)/settings': SettingsTab,
};

describe('tab layout', () => {
  afterEach(() => {
    jest.restoreAllMocks();
    mockNeedsAction = false;
  });

  it.each(['Recordings', 'Sources', 'Settings'])(
    'TabsLayout: the %s tab has an icon and a label',
    async (title) => {
      await renderRouter(routes);

      const tab = await screen.findByLabelText(new RegExp(`^${title}, tab`));
      expect(tab).toBeOnTheScreen();
      // The glyph (hidden text of the icon font) and the label, in the one tab button.
      expect(within(tab).getByText(title)).toBeOnTheScreen();
      // (The bar draws a glyph for the active and one for the inactive state.)
      const texts = within(tab).getAllByText(/./, { includeHiddenElements: true });
      expect(texts.length).toBeGreaterThan(1);
    },
  );

  it('TabsLayout: tabs fade and the bar is 58 high', async () => {
    jest
      .spyOn(safeArea, 'useSafeAreaInsets')
      .mockReturnValue({ top: 0, bottom: 0, left: 0, right: 0 });
    mockTabOptions.length = 0;

    await renderRouter(routes);

    await screen.findByLabelText(/^Recordings, tab/);
    const options = mockTabOptions[0] as {
      animation: string;
      transitionSpec: { animation: string; config: { duration: number } };
      tabBarStyle: { height: number };
    };
    expect(options.animation).toBe('fade');
    expect(options.transitionSpec).toEqual({ animation: 'timing', config: { duration: 150 } });
    expect(options.tabBarStyle.height).toBe(58);
  });

  it('TabsLayout: the scene gets the top inset', async () => {
    jest
      .spyOn(safeArea, 'useSafeAreaInsets')
      .mockReturnValue({ top: 37, bottom: 0, left: 0, right: 0 });

    await renderRouter(routes);

    const root = await screen.findByTestId(screenTestIds.recordings);
    const paddings = [];
    for (let node = root.parent; node; node = node.parent) {
      const padding = StyleSheet.flatten(node.props.style)?.paddingTop;
      if (padding !== undefined) paddings.push(padding);
    }
    expect(paddings).toContain(37);
  });

  it('SettingsTabShowsADotWhenSomethingNeedsAttention', async () => {
    mockNeedsAction = true;

    await renderRouter(routes);

    const tab = await screen.findByLabelText(/^Settings, tab, 3 of 3, needs attention$/);
    expect(within(tab).getAllByTestId('settings-tab-dot').length).toBeGreaterThan(0);
  });

  it('NoDotWhenNothingNeedsAttention', async () => {
    await renderRouter(routes);

    const tab = await screen.findByLabelText(/^Settings, tab, 3 of 3$/);
    expect(within(tab).queryByTestId('settings-tab-dot')).toBeNull();
  });
});
