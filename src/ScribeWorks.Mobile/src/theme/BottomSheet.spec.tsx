import { act, render, screen } from '@testing-library/react-native';
import type { ComponentType, ReactNode, Ref } from 'react';
import { BackHandler, Text } from 'react-native';
import { BottomSheet } from './BottomSheet';

// A recording stand-in for the library's modal: it keeps the last instance's calls and the onDismiss it was given.
const mockModal = {
  present: jest.fn(),
  dismiss: jest.fn(),
  onDismiss: undefined as undefined | (() => void),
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
        }: {
          children?: ReactNode;
          onDismiss?: () => void;
          handleComponent?: ComponentType;
        },
        ref: Ref<unknown>,
      ) => {
        mockModal.onDismiss = onDismiss;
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
});
