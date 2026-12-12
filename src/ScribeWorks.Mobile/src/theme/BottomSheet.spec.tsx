import { act, render, screen } from '@testing-library/react-native';
import type { ComponentType, ReactNode, Ref } from 'react';
import { BackHandler, Dimensions, Keyboard, Text } from 'react-native';
import { BottomSheet } from './BottomSheet';

// A recording stand-in for the library's modal: it keeps the last instance's calls and the onDismiss it was given.
const mockModal = {
  present: jest.fn(),
  dismiss: jest.fn(),
  onDismiss: undefined as undefined | (() => void),
  props: {} as Record<string, unknown>,
};
jest.mock('@gorhom/bottom-sheet', () => {
  const React = jest.requireActual<typeof import('react')>('react');
  const actual = jest.requireActual('@gorhom/bottom-sheet/mock');
  return {
    ...actual,
    BottomSheetModal: React.forwardRef((arguments_: Record<string, unknown>, ref: Ref<unknown>) => {
      const {
        children,
        onDismiss,
        handleComponent: Handle,
      } = arguments_ as {
        children?: ReactNode;
        onDismiss?: () => void;
        handleComponent?: ComponentType;
      };
      mockModal.onDismiss = onDismiss;
      mockModal.props = arguments_;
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
    }),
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
  beforeEach(() => jest.clearAllMocks());

  it('presents when open turns true and calls onClose when dismissed', async () => {
    const onClose = jest.fn();
    const view = await render(sheet(false, onClose));
    expect(mockModal.present).not.toHaveBeenCalled();
    await view.rerender(sheet(true, onClose));
    expect(mockModal.present).toHaveBeenCalledTimes(1);
    await act(async () => mockModal.onDismiss?.());
    expect(onClose).toHaveBeenCalledTimes(1);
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
    beforeEach(() => {
      for (const name of Object.keys(listeners)) delete listeners[name];
      jest.spyOn(Keyboard, 'addListener').mockImplementation(((name: string, callback: never) => {
        listeners[name] = callback;
        return { remove: jest.fn() };
      }) as never);
    });
    const keyboardSheet = (fill?: boolean) => (
      <BottomSheet open onClose={jest.fn()} keyboard fill={fill} title="Search">
        <Text>row</Text>
      </BottomSheet>
    );

    it('pans, because the window does not resize for the keyboard', async () => {
      await render(keyboardSheet());
      expect(mockModal.props.android_keyboardInputMode).toBe('adjustPan');
      expect(mockModal.props.keyboardBehavior).toBe('interactive');
    });

    it('caps its height to the room above the keyboard and restores it when the keyboard closes', async () => {
      await render(keyboardSheet());
      const closed = mockModal.props.maxDynamicContentSize as number;
      await act(async () => listeners.keyboardDidShow({ endCoordinates: { height: 600 } }));
      const open = mockModal.props.maxDynamicContentSize as number;
      expect(open).toBeLessThan(closed);
      expect(open).toBeLessThanOrEqual(Math.round(Dimensions.get('window').height) - 600);
      await act(async () => listeners.keyboardDidHide({}));
      expect(mockModal.props.maxDynamicContentSize).toBe(closed);
    });

    it('does not listen to the keyboard for a sheet without text fields', async () => {
      await render(sheet(true));
      expect(listeners.keyboardDidShow).toBeUndefined();
    });
  });
});
