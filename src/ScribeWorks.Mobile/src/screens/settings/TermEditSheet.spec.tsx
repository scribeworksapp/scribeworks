import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { TermEditSheet } from './TermEditSheet';

describe('TermEditSheet', () => {
  it('Save is busy and ignores a second tap', async () => {
    let finish: () => void = () => undefined;
    const onSave = jest.fn(
      () =>
        new Promise<void>((resolve) => {
          finish = resolve;
        }),
    );
    await render(<TermEditSheet open initial={null} onSave={onSave} onClose={jest.fn()} />);
    await fireEvent.changeText(screen.getByLabelText('Write as'), 'kubectl');
    await fireEvent.press(screen.getByText('Save'));
    await fireEvent.press(screen.getByText('Save'));
    expect(onSave).toHaveBeenCalledTimes(1);
    finish();
    await waitFor(() => expect(screen.getByLabelText('Save')).not.toBeDisabled());
    await fireEvent.press(screen.getByText('Save'));
    expect(onSave).toHaveBeenCalledTimes(2);
  });
});
