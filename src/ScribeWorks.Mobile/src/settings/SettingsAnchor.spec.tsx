import { render, screen, act } from '@testing-library/react-native';
import { Text, View } from 'react-native';
import {
  GroupScrollProvider,
  SettingsAnchor,
  useGroupScroll,
  useScrollToRow,
} from './SettingsAnchor';

// Lays every measured view out at y = 120 in the group's content.
function measureAt(y: number) {
  return jest
    .spyOn(View.prototype as unknown as { measureLayout: () => void }, 'measureLayout')
    .mockImplementation(((_relativeTo: unknown, onSuccess: (x: number, y: number) => void) =>
      onSuccess(0, y)) as never);
}

function Jump({ rowId, onResult }: { rowId: string; onResult: (found: boolean) => void }) {
  const jump = useScrollToRow(rowId);
  return <Text onPress={() => onResult(jump())}>jump</Text>;
}

function Peek({ rowId, onPosition }: { rowId: string; onPosition: (y?: number) => void }) {
  const scroll = useGroupScroll();
  return <Text onPress={() => onPosition(scroll?.positionOf(rowId))}>peek</Text>;
}

describe('SettingsAnchor', () => {
  afterEach(() => jest.restoreAllMocks());

  it('AnchorReportsItsRowPosition: a laid-out row can be scrolled to', async () => {
    measureAt(120);
    const scrollTo = jest.fn();
    const positions: (number | undefined)[] = [];
    const found: boolean[] = [];
    await render(
      <GroupScrollProvider scrollTo={scrollTo}>
        <SettingsAnchor rowId="upload-storage.mobile-data">
          <Text>Use mobile data</Text>
        </SettingsAnchor>
        <Peek rowId="upload-storage.mobile-data" onPosition={(y) => positions.push(y)} />
        <Jump rowId="upload-storage.mobile-data" onResult={(f) => found.push(f)} />
        <Jump rowId="missing.row" onResult={(f) => found.push(f)} />
      </GroupScrollProvider>,
    );
    const anchored = screen.getByText('Use mobile data').parent!;
    await act(async () => {
      anchored.props.onLayout?.({ nativeEvent: { layout: { x: 0, y: 0, width: 1, height: 1 } } });
    });
    await act(async () => screen.getAllByText('peek')[0].props.onPress());
    await act(async () => screen.getAllByText('jump')[0].props.onPress());
    await act(async () => screen.getAllByText('jump')[1].props.onPress());

    expect(positions).toEqual([120]);
    expect(scrollTo).toHaveBeenCalledWith(120);
    expect(found).toEqual([true, false]);
  });

  it('AnchorReportsItsRowPosition: outside a group it only draws its child', async () => {
    await render(
      <SettingsAnchor rowId="x.y">
        <Text>Alone</Text>
      </SettingsAnchor>,
    );
    expect(screen.getByText('Alone')).toBeOnTheScreen();
  });
});
