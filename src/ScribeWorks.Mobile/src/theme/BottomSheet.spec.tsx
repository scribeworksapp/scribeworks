import { act, render, screen } from '@testing-library/react-native';
import type { ComponentType, ReactNode, Ref } from 'react';
import * as safeArea from 'react-native-safe-area-context';
import { BackHandler, Dimensions, Keyboard, Platform, StyleSheet, Text } from 'react-native';
import { BottomSheet } from './BottomSheet';
import { space } from './tokens';

// A recording stand-in for the library's modal: it keeps the last instance's calls and the onDismiss it was given.
const mockModal = {
  present: jest.fn(),
  dismiss: jest.fn(),
  onDismiss: undefined as undefined | (() => void),
  // One entry per mounted modal instance: the onDismiss each was last given.
  instances: [] as { onDismiss?: () => void }[],
  props: {} as Record<string, unknown>,
};
jest.mock('@gorhom/bottom-sheet', () => {
  const React = jest.requireActual<typeof import('react')>('react');
  const actual = jest.requireActual('@gorhom/bottom-sheet/mock');
  return {
    ...actual,
    BottomSheetModal: React.forwardRef(
      (
        {
          children,
          onDismiss,
          handleComponent: Handle,
          android_keyboardInputMode,
          keyboardBehavior,
          maxDynamicContentSize,
        }: {
          children?: ReactNode;
          onDismiss?: () => void;
          handleComponent?: ComponentType;
          android_keyboardInputMode?: string;
          keyboardBehavior?: string;
          maxDynamicContentSize?: number;
        },
        ref: Ref<unknown>,
      ) => {
        const instance = React.useRef<{ onDismiss?: () => void } | null>(null);
        if (!instance.current) {
          instance.current = {};
          mockModal.instances.push(instance.current);
        }
        instance.current.onDismiss = onDismiss;
        mockModal.onDismiss = onDismiss;
        mockModal.props = { android_keyboardInputMode, keyboardBehavior, maxDynamicContentSize };
        React.useImperativeHandle(ref, () => ({
          present: mockModal.present,
          dismiss: mockModal.dismiss,
        }));
        return React.createElement(
          React.Fragment,
          null,
          Handle ? React.createElement(Handle) : null,
          children,
        );
      },
    ),
  };
});

function sheet(open: boolean, onClose = jest.fn()) {
  return (
    <BottomSheet open={open} onClose={onClose} title="Model">
      <Text>row</Text>
    </BottomSheet>
  );
}

describe('BottomSheet', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockModal.instances = [];
  });

  it('presents when open turns true and calls onClose when dismissed', async () => {
    const onClose = jest.fn();
    const view = await render(sheet(false, onClose));
    expect(mockModal.present).not.toHaveBeenCalled();
    await view.rerender(sheet(true, onClose));
    expect(mockModal.present).toHaveBeenCalledTimes(1);
    await act(async () => mockModal.onDismiss?.());
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('dismisses a keyboard left up behind the sheet when it opens, and not before', async () => {
    const dismiss = jest.spyOn(Keyboard, 'dismiss').mockImplementation(() => undefined);
    const view = await render(sheet(false));
    expect(dismiss).not.toHaveBeenCalled();
    await view.rerender(sheet(true));
    expect(dismiss).toHaveBeenCalledTimes(1);
    dismiss.mockRestore();
  });

  it('renders neither title nor children while closed, and both once open', async () => {
    const view = await render(sheet(false));
    expect(screen.queryByText('Model')).toBeNull();
    expect(screen.queryByText('row')).toBeNull();
    await view.rerender(sheet(true));
    expect(screen.getByText('Model')).toBeTruthy();
    expect(screen.getByText('row')).toBeTruthy();
  });

  it('dismisses the modal when open turns false without calling onClose', async () => {
    const onClose = jest.fn();
    const view = await render(sheet(true, onClose));
    await view.rerender(sheet(false, onClose));
    expect(mockModal.dismiss).toHaveBeenCalledTimes(1);
    await act(async () => mockModal.onDismiss?.());
    expect(onClose).not.toHaveBeenCalled();
  });

  it('gives every opening its own modal, and the earlier one cannot close the next', async () => {
    const onClose = jest.fn();
    const view = await render(sheet(true, onClose));
    expect(mockModal.instances).toHaveLength(1);
    await view.rerender(sheet(false, onClose));
    expect(mockModal.instances).toHaveLength(1);
    await view.rerender(sheet(true, onClose));
    expect(mockModal.instances).toHaveLength(2);
    expect(mockModal.present).toHaveBeenCalledTimes(2);
    // The first modal finishes its own close late, while the second is open.
    await act(async () => mockModal.instances[0].onDismiss?.());
    expect(onClose).not.toHaveBeenCalled();
    await act(async () => mockModal.instances[1].onDismiss?.());
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('reports nothing once it is taken off the page while open', async () => {
    const onClose = jest.fn();
    const view = await render(sheet(true, onClose));
    await view.unmount();
    mockModal.instances[0].onDismiss?.();
    expect(onClose).not.toHaveBeenCalled();
  });

  it('shows the title and handle', async () => {
    await render(sheet(true));
    expect(screen.getByText('Model')).toBeTruthy();
    expect(screen.getByTestId('sheet-handle')).toBeTruthy();
    expect(screen.getByText('row')).toBeTruthy();
  });

  it('the back button closes it', async () => {
    let handler: ((event: never) => boolean | null | undefined) | undefined;
    const remove = jest.fn();
    jest.spyOn(BackHandler, 'addEventListener').mockImplementation((_event, callback) => {
      handler = callback;
      return { remove };
    });
    const onClose = jest.fn();
    const view = await render(sheet(true, onClose));
    expect(handler?.(undefined as never)).toBe(true);
    expect(onClose).toHaveBeenCalledTimes(1);
    await view.rerender(sheet(false, onClose));
    expect(remove).toHaveBeenCalled();
  });

  describe('keyboard sheets', () => {
    // The window is not resized for the keyboard (edge-to-edge), so the sheet pans and caps its own height.
    const listeners: Record<string, (event: unknown) => void> = {};
    const keyboardSheet = (fill?: boolean) => (
      <BottomSheet open onClose={jest.fn()} keyboard fill={fill} title="Search">
        <Text>row</Text>
      </BottomSheet>
    );
    const windowHeight = Dimensions.get('window').height;
    const withInsets = (top: number, bottom: number) =>
      jest.spyOn(safeArea, 'useSafeAreaInsets').mockReturnValue({ top, bottom, left: 0, right: 0 });
    const showKeyboard = (height: number) =>
      act(async () => listeners.keyboardDidShow({ endCoordinates: { height } }));

    // The minHeight of the sheet's content: the closest ancestor of the rows that sets one.
    const contentMinHeight = () => {
      for (let node = screen.getByText('row').parent; node; node = node.parent) {
        const minHeight = StyleSheet.flatten(node.props.style)?.minHeight;
        if (minHeight !== undefined) return minHeight;
      }
      return undefined;
    };

    beforeEach(() => {
      for (const name of Object.keys(listeners)) delete listeners[name];
      jest.spyOn(Keyboard, 'addListener').mockImplementation(((name: string, callback: never) => {
        listeners[name] = callback;
        return { remove: jest.fn() };
      }) as never);
    });
    const platform = Platform.OS;
    afterEach(() => {
      Platform.OS = platform;
      jest.restoreAllMocks();
    });

    it('pans, because the window does not resize for the keyboard', async () => {
      await render(keyboardSheet());
      expect(mockModal.props.android_keyboardInputMode).toBe('adjustPan');
      expect(mockModal.props.keyboardBehavior).toBe('interactive');
    });

    it('restores its height when the keyboard closes', async () => {
      await render(keyboardSheet());
      const closed = mockModal.props.maxDynamicContentSize;
      await showKeyboard(600);
      expect(mockModal.props.maxDynamicContentSize).toBeLessThan(closed as number);
      await act(async () => listeners.keyboardDidHide({}));
      expect(mockModal.props.maxDynamicContentSize).toBe(closed);
    });

    it('on Android adds the navigation bar to the keyboard height and keeps clear of the status bar', async () => {
      Platform.OS = 'android';
      withInsets(24, 48);
      await render(keyboardSheet());
      await showKeyboard(600);
      expect(mockModal.props.maxDynamicContentSize).toBe(Math.round(windowHeight - 600 - 48 - 24));
    });

    it('on iOS the keyboard height already includes the home indicator', async () => {
      Platform.OS = 'ios';
      withInsets(47, 34);
      await render(keyboardSheet());
      await showKeyboard(600);
      expect(mockModal.props.maxDynamicContentSize).toBe(Math.round(windowHeight - 600 - 47));
    });

    it('fill holds the content at the whole room, less the handle and the bottom padding', async () => {
      Platform.OS = 'android';
      withInsets(24, 48);
      const view = await render(keyboardSheet(true));
      await showKeyboard(600);
      const room = windowHeight - 600 - 48 - 24;
      expect(contentMinHeight()).toBe(Math.round(room) - 21 - (48 + space.s));
      await view.rerender(keyboardSheet(false));
      expect(contentMinHeight()).toBeUndefined();
    });

    it('does not listen to the keyboard for a sheet without text fields', async () => {
      await render(sheet(true));
      expect(listeners.keyboardDidShow).toBeUndefined();
    });
  });
});
