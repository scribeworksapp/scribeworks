import { render, screen } from '@testing-library/react-native';
import { StyleSheet } from 'react-native';
import * as safeArea from 'react-native-safe-area-context';
import { OptionSheet } from './OptionSheet';

describe('OptionSheet', () => {
  afterEach(() => jest.restoreAllMocks());

  it('pads the scrolling content by the bottom inset (SCR-318)', async () => {
    jest
      .spyOn(safeArea, 'useSafeAreaInsets')
      .mockReturnValue({ top: 0, bottom: 48, left: 0, right: 0 });

    await render(
      <OptionSheet
        title="Language"
        options={[{ key: 'vi', label: 'Vietnamese' }]}
        selectedKey="vi"
        onPick={() => {}}
        onClose={() => {}}
      />,
    );

    const content = screen.getByTestId('option-sheet-scroll').props.contentContainerStyle;
    expect(StyleSheet.flatten(content).paddingBottom).toBe(48);
  });
});

describe('OptionSheet without an inset', () => {
  it('keeps 16 of room under the last row', async () => {
    jest
      .spyOn(safeArea, 'useSafeAreaInsets')
      .mockReturnValue({ top: 0, bottom: 0, left: 0, right: 0 });

    await render(
      <OptionSheet
        title="Language"
        options={[]}
        selectedKey=""
        onPick={() => {}}
        onClose={() => {}}
      />,
    );

    const content = screen.getByTestId('option-sheet-scroll').props.contentContainerStyle;
    expect(StyleSheet.flatten(content).paddingBottom).toBe(16);
  });
});
