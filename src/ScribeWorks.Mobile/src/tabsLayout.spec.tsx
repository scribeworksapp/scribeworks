import { renderRouter, screen, within } from 'expo-router/testing-library';
import { StyleSheet } from 'react-native';
import * as safeArea from 'react-native-safe-area-context';
import TabsLayout from '../app/(tabs)/_layout';
import IndexTab from '../app/(tabs)/index';
import SettingsTab from '../app/(tabs)/settings';
import SourcesTab from '../app/(tabs)/sources';
import { screenTestIds } from './screens/screenTestIds';

const routes = {
  '(tabs)/_layout': TabsLayout,
  '(tabs)/index': IndexTab,
  '(tabs)/sources': SourcesTab,
  '(tabs)/settings': SettingsTab,
};

describe('tab layout', () => {
  afterEach(() => jest.restoreAllMocks());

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
});
