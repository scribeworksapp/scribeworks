import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { Toggle } from './Toggle';

const checked = () => screen.getByRole('switch', { name: 'Find speakers' });

describe('Toggle', () => {
  it('Toggle: flips at once', async () => {
    let finish: () => void = () => undefined;
    const onChange = jest.fn(() => new Promise<void>((resolve) => (finish = resolve)));
    await render(<Toggle value={false} onChange={onChange} accessibilityLabel="Find speakers" />);

    await fireEvent.press(checked());

    expect(onChange).toHaveBeenCalledWith(true);
    expect(checked()).toBeChecked();
    await act(async () => finish());
    expect(checked()).toBeChecked();
  });

  it('Toggle: rolls back and calls onError when the save fails', async () => {
    const failure = new Error('offline');
    const onError = jest.fn();
    await render(
      <Toggle
        value={false}
        onChange={() => Promise.reject(failure)}
        onError={onError}
        accessibilityLabel="Find speakers"
      />,
    );

    await fireEvent.press(checked());

    expect(onError).toHaveBeenCalledWith(failure);
    expect(checked()).not.toBeChecked();
  });
});
