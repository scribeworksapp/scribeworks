import { act, fireEvent, render, screen, userEvent } from '@testing-library/react-native';
import * as Haptics from 'expo-haptics';
import * as reanimated from 'react-native-reanimated';
import { useReducedMotion } from 'react-native-reanimated';
import { StyleSheet, Text } from 'react-native';
import { createFakeHapticsSettings } from '../core/haptics/fakeHapticsSettings';
import { ServicesProvider } from '../services/ServicesProvider';
import { Banner } from './Banner';
import { FadeInRise } from './FadeInRise';
import { ProgressBar } from './ProgressBar';
import { StatusLine } from './StatusLine';
import { ToastProvider, useToast } from './Toast';
import { lightColors } from './tokens';

function Trigger({ text, tone }: { text: string; tone?: 'info' | 'error' }) {
  const toast = useToast();
  return <Text onPress={() => toast.show(text, { tone })}>go</Text>;
}

async function renderToast(text: string, tone?: 'info' | 'error') {
  await render(
    <ServicesProvider overrides={{ hapticsSettings: createFakeHapticsSettings(true) }}>
      <ToastProvider>
        <Trigger text={text} tone={tone} />
      </ToastProvider>
    </ServicesProvider>,
  );
  await act(async () => undefined);
}

describe('Toast', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    jest.useFakeTimers();
  });
  afterEach(() => jest.useRealTimers());

  it('Toast: shows the text and hides it', async () => {
    await renderToast('Summary copied');
    expect(screen.queryByText('Summary copied')).toBeNull();

    await fireEvent.press(screen.getByText('go'));
    expect(screen.getByText('Summary copied')).toBeOnTheScreen();
    expect(Haptics.notificationAsync).not.toHaveBeenCalled();

    await act(async () => {
      jest.advanceTimersByTime(2600);
    });
    expect(screen.queryByText('Summary copied')).toBeNull();
  });

  it('Toast: an error toast plays the error haptic', async () => {
    await renderToast('Could not save', 'error');

    await fireEvent.press(screen.getByText('go'));

    expect(screen.getByText('Could not save')).toBeOnTheScreen();
    expect(Haptics.notificationAsync).toHaveBeenCalledWith(Haptics.NotificationFeedbackType.Error);
  });
});

describe('StatusLine', () => {
  it('StatusLine: one line with the stage text and a bar', async () => {
    await render(
      <StatusLine
        testID="status"
        text="Transcribing 54% · speakers on server"
        progress={0.54}
        tone="info"
      />,
    );

    expect(screen.getByText('Transcribing 54%')).toBeOnTheScreen();
    expect(screen.getByText(/speakers on server/)).toBeOnTheScreen();
    expect(screen.getByTestId('status').props.accessibilityLabel).toBe(
      'Transcribing 54% · speakers on server',
    );
    expect(StyleSheet.flatten(screen.getByTestId('status-bar-fill').props.style).width).toBe('54%');
  });

  it('StatusLine: calls onPress', async () => {
    const onPress = jest.fn();
    await render(<StatusLine testID="status" text="Queued" onPress={onPress} />);

    await userEvent.press(screen.getByTestId('status'));

    expect(onPress).toHaveBeenCalledTimes(1);
  });
});

describe('Banner', () => {
  it('Banner: shows +N and calls onMore', async () => {
    const onMore = jest.fn();
    await render(
      <Banner tone="failed" text="Upload failed · server unreachable" more={1} onMore={onMore} />,
    );

    await fireEvent.press(screen.getByText('+1'));

    expect(onMore).toHaveBeenCalledTimes(1);
  });

  it('Banner: action busy ignores a second press', async () => {
    const onPress = jest.fn();
    const { rerender } = await render(
      <Banner tone="needs" text="No speakers" action={{ label: 'Upload audio', onPress }} />,
    );
    await fireEvent.press(screen.getByText('Upload audio'));
    expect(onPress).toHaveBeenCalledTimes(1);

    await rerender(
      <Banner
        tone="needs"
        text="No speakers"
        action={{ label: 'Upload audio', onPress, busy: true }}
      />,
    );
    await fireEvent.press(screen.getByText('Upload audio'));
    expect(onPress).toHaveBeenCalledTimes(1);
  });
});

describe('Banner layout', () => {
  it('Banner: the action sits after the text and before +N, with a muted tail', async () => {
    await render(
      <Banner
        tone="needs"
        text="No speakers · attach audio"
        action={{ label: 'Attach', onPress: jest.fn() }}
        more={2}
        onMore={jest.fn()}
      />,
    );

    const labels = screen.getAllByRole('button').map((button) => button.props.accessibilityLabel);
    expect(labels).toEqual([undefined, '2 more']);
    expect(screen.getAllByRole('button')[0]).toHaveTextContent('Attach');
    expect(StyleSheet.flatten(screen.getByText(/attach audio/).props.style).color).toBe(
      lightColors.inkMuted,
    );
  });
});

describe('motion helpers', () => {
  beforeEach(() => jest.mocked(useReducedMotion).mockReturnValue(false));
  afterEach(() => jest.mocked(useReducedMotion).mockReturnValue(false));

  it('FadeInRise: a plain fade under Reduce Motion', async () => {
    await render(
      <FadeInRise testID="rise">
        <Text>line</Text>
      </FadeInRise>,
    );
    expect(StyleSheet.flatten(screen.getByTestId('rise').props.style).transform).toEqual([
      { translateY: 8 },
    ]);

    jest.mocked(useReducedMotion).mockReturnValue(true);
    await render(
      <FadeInRise testID="rise-reduced">
        <Text>line</Text>
      </FadeInRise>,
    );
    expect(StyleSheet.flatten(screen.getByTestId('rise-reduced').props.style).transform).toEqual([
      { translateY: 0 },
    ]);
  });

  it('ProgressBar: animates over the slow duration', async () => {
    const timing = jest.spyOn(reanimated, 'withTiming');
    const { rerender } = await render(<ProgressBar testID="bar" value={0.2} />);
    await rerender(<ProgressBar testID="bar" value={0.6} />);

    expect(timing).toHaveBeenCalledWith(0.6, expect.objectContaining({ duration: 250 }));
    timing.mockRestore();
  });

  it('ProgressBar: fills to its value and clamps', async () => {
    await render(<ProgressBar testID="bar" value={1.4} />);

    expect(StyleSheet.flatten(screen.getByTestId('bar-fill').props.style).width).toBe('100%');
  });
});

describe('Toast with an action', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    jest.useFakeTimers();
  });
  afterEach(() => jest.useRealTimers());

  function Fire({
    onPress,
    label = 'go',
    text = 'Thai off from 12:47',
  }: {
    onPress?: () => void;
    label?: string;
    text?: string;
  }) {
    const toast = useToast();
    return (
      <Text
        onPress={() =>
          toast.show(
            text,
            onPress
              ? {
                  detail: 'The part before keeps English and Thai',
                  action: { label: 'Undo', onPress },
                }
              : undefined,
          )
        }
      >
        {label}
      </Text>
    );
  }
  // The toast's layer is the nearest ancestor that sets pointerEvents.
  const layerPointerEvents = () => {
    let node = screen.getByTestId('toast').parent;
    while (node && node.props.pointerEvents === undefined) node = node.parent;
    return node?.props.pointerEvents;
  };
  const wrap = (node: React.ReactNode) => (
    <ServicesProvider overrides={{ hapticsSettings: createFakeHapticsSettings(true) }}>
      <ToastProvider>{node}</ToastProvider>
    </ServicesProvider>
  );

  it('Toast: shows its detail, and Undo calls onPress once and closes it', async () => {
    const onPress = jest.fn();
    await render(wrap(<Fire onPress={onPress} />));
    await fireEvent.press(screen.getByText('go'));

    expect(screen.getByText('The part before keeps English and Thai')).toBeOnTheScreen();
    await fireEvent.press(screen.getByRole('button', { name: 'Undo' }));

    expect(onPress).toHaveBeenCalledTimes(1);
    expect(screen.queryByText('Thai off from 12:47')).toBeNull();
  });

  it('Toast: lets touches through, except on the toast when it has an action', async () => {
    await render(wrap(<Fire onPress={jest.fn()} />));
    await fireEvent.press(screen.getByText('go'));
    expect(layerPointerEvents()).toBe('box-none');
  });

  it('Toast: without an action it still lets touches through', async () => {
    await render(wrap(<Fire />));
    await fireEvent.press(screen.getByText('go'));
    expect(layerPointerEvents()).toBe('none');
  });

  it('Toast: a second toast replaces one with an action without calling it', async () => {
    const onPress = jest.fn();
    await render(
      wrap(
        <>
          <Fire onPress={onPress} />
          <Fire label="again" text="Second" />
        </>,
      ),
    );
    await fireEvent.press(screen.getByText('go'));
    await fireEvent.press(screen.getByText('again'));

    expect(onPress).not.toHaveBeenCalled();
    expect(screen.getByText('Second')).toBeOnTheScreen();
    expect(screen.queryByText('Thai off from 12:47')).toBeNull();
  });

  it('Toast: durationMs sets how long it stays', async () => {
    function Long() {
      const toast = useToast();
      return <Text onPress={() => toast.show('Long', { durationMs: 6000 })}>go</Text>;
    }
    await render(wrap(<Long />));
    await fireEvent.press(screen.getByText('go'));
    await act(async () => {
      jest.advanceTimersByTime(5000);
    });
    expect(screen.getByText('Long')).toBeOnTheScreen();
    await act(async () => {
      jest.advanceTimersByTime(1100);
    });
    expect(screen.queryByText('Long')).toBeNull();
  });

  function Placed({ bottom }: { bottom?: number }) {
    const toast = useToast();
    return <Text onPress={() => toast.show('Placed', { bottom })}>go</Text>;
  }
  const layerPadding = () =>
    StyleSheet.flatten(screen.getByTestId('toast').parent!.props.style).paddingBottom;

  it('Toast: bottom sets the distance from the bottom edge', async () => {
    await render(wrap(<Placed bottom={321} />));
    await fireEvent.press(screen.getByText('go'));
    expect(layerPadding()).toBe(321);
  });

  it('Toast: without bottom the default stays', async () => {
    await render(wrap(<Placed />));
    await fireEvent.press(screen.getByText('go'));
    expect(layerPadding()).toBeGreaterThan(0);
    expect(layerPadding()).not.toBe(321);
  });
});
