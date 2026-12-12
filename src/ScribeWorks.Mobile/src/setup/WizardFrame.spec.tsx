import { fireEvent, render, screen } from '@testing-library/react-native';
import { WizardFrame, wizardTestIds } from './WizardFrame';

const base = { heading: 'Which languages?', primary: { label: 'Next', onPress: () => undefined } };

describe('WizardFrame', () => {
  it('FrameShowsDotsAndStepLabel', async () => {
    await render(
      <WizardFrame
        {...base}
        progress={{ index: 1, count: 5 }}
        eyebrow="Languages"
        intro="Pick some"
      />,
    );

    expect(screen.getByText('2 of 5')).toBeTruthy();
    expect(
      screen.getByTestId(wizardTestIds.dots, { includeHiddenElements: true }).children,
    ).toHaveLength(5);
    expect(screen.getByText('LANGUAGES')).toBeTruthy();
    expect(screen.getByText('Which languages?')).toBeTruthy();
    expect(screen.getByText('Pick some')).toBeTruthy();
  });

  it('shows Optional and no dots without progress', async () => {
    await render(<WizardFrame {...base} />);

    expect(screen.getByText('Optional')).toBeTruthy();
    expect(screen.queryByTestId(wizardTestIds.dots, { includeHiddenElements: true })).toBeNull();
  });

  it('FrameCloseCallsOnClose', async () => {
    const onClose = jest.fn();
    await render(<WizardFrame {...base} onClose={onClose} />);

    await fireEvent.press(screen.getByTestId(wizardTestIds.close));

    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('draws the buttons and their handlers', async () => {
    const next = jest.fn();
    const skip = jest.fn();
    await render(
      <WizardFrame
        {...base}
        primary={{ label: 'Check key', onPress: next }}
        secondary={{ label: 'Skip', onPress: skip }}
      />,
    );

    await fireEvent.press(screen.getByText('Check key'));
    await fireEvent.press(screen.getByText('Skip'));

    expect(next).toHaveBeenCalledTimes(1);
    expect(skip).toHaveBeenCalledTimes(1);
  });

  it('BusyPrimaryIgnoresASecondPress', async () => {
    const onPress = jest.fn();
    await render(<WizardFrame {...base} primary={{ label: 'Next', onPress, busy: true }} />);

    await fireEvent.press(screen.getByTestId(wizardTestIds.primary));
    await fireEvent.press(screen.getByTestId(wizardTestIds.primary));

    expect(onPress).not.toHaveBeenCalled();
  });

  it('a disabled primary does not fire', async () => {
    const onPress = jest.fn();
    await render(<WizardFrame {...base} primary={{ label: 'Next', onPress, disabled: true }} />);

    await fireEvent.press(screen.getByTestId(wizardTestIds.primary));

    expect(onPress).not.toHaveBeenCalled();
  });
});
