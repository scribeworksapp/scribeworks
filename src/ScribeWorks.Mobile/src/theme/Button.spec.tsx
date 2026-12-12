import { fireEvent, render, screen } from '@testing-library/react-native';
import { Button } from './Button';

describe('Button', () => {
  it('Button: busy shows the busy label and ignores a second press', async () => {
    const onPress = jest.fn();
    const view = await render(
      <Button variant="primary" label="Upload now" busyLabel="Uploading..." onPress={onPress} />,
    );
    await fireEvent.press(screen.getByRole('button'));
    expect(onPress).toHaveBeenCalledTimes(1);

    await view.rerender(
      <Button
        variant="primary"
        label="Upload now"
        busyLabel="Uploading..."
        onPress={onPress}
        busy
      />,
    );
    await fireEvent.press(screen.getByRole('button'));

    expect(screen.getByText('Uploading...')).toBeOnTheScreen();
    expect(screen.queryByText('Upload now')).toBeNull();
    expect(onPress).toHaveBeenCalledTimes(1);
  });

  it('Button: keeps its width while busy', async () => {
    const view = await render(
      <Button variant="secondary" label="Try again" busyLabel="Trying..." onPress={jest.fn()} />,
    );
    const both = () => [
      screen.getByText('Try again', { includeHiddenElements: true }),
      screen.getByText('Trying...', { includeHiddenElements: true }),
    ];
    expect(both()).toHaveLength(2);

    await view.rerender(
      <Button
        variant="secondary"
        label="Try again"
        busyLabel="Trying..."
        onPress={jest.fn()}
        busy
      />,
    );

    // Both labels stay laid out; only one is visible, so the wider one sets the width in both states.
    expect(both()).toHaveLength(2);
    expect(screen.getByText('Try again', { includeHiddenElements: true })).toHaveStyle({
      height: 0,
    });
    expect(screen.getByText('Trying...')).not.toHaveStyle({ height: 0 });
  });
});
