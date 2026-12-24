import { fireEvent, render, screen } from '@testing-library/react-native';
import { ListRow, SettingsRow } from './ListRow';

describe('ListRow', () => {
  it('ListRow: one line is 48 high and two lines 58', async () => {
    await render(
      <>
        <ListRow testID="one" title="Role" value="Admin" />
        <ListRow testID="two" title="Model" detail="On this phone" />
        <ListRow testID="forced" title="Model" lines={2} />
      </>,
    );

    expect(screen.getByTestId('one')).toHaveStyle({ height: 48 });
    expect(screen.getByTestId('two')).toHaveStyle({ minHeight: 58 });
    expect(screen.getByTestId('forced')).toHaveStyle({ height: 58 });
  });

  it('SettingsRow: 56 high with a description', async () => {
    await render(
      <>
        <SettingsRow testID="with" title="Vocabulary" description="Synced 2 min ago" />
        <SettingsRow testID="without" title="Role" />
      </>,
    );

    expect(screen.getByTestId('with')).toHaveStyle({ minHeight: 56 });
    expect(screen.getByText('Synced 2 min ago')).toBeOnTheScreen();
    expect(screen.getByTestId('without')).toHaveStyle({ height: 48 });
  });

  it('SettingsRow: a wrapped description is not cut and the row can grow', async () => {
    await render(
      <>
        <SettingsRow testID="cut" title="Background" description="One line" />
        <SettingsRow testID="wrapped" title="Background" description="Whole text" wrapDescription />
      </>,
    );

    expect(screen.getByText('One line').props.numberOfLines).toBe(1);
    expect(screen.getByText('Whole text').props.numberOfLines).toBeUndefined();
    expect(screen.getByTestId('wrapped')).toHaveStyle({ minHeight: 56 });
    expect(screen.getByTestId('wrapped')).not.toHaveStyle({ height: 56 });
  });

  it('ListRow: disabled dims and ignores a press', async () => {
    const onPress = jest.fn();
    await render(<ListRow testID="row" title="Model" disabled onPress={onPress} />);

    expect(screen.getByTestId('row')).toHaveStyle({ opacity: 0.4 });
    await fireEvent.press(screen.getByTestId('row'));
    expect(onPress).not.toHaveBeenCalled();
  });

  it('ListRow: busy shows a spinner and ignores a press', async () => {
    const onPress = jest.fn();
    await render(<ListRow testID="row" title="Model" busy onPress={onPress} />);

    expect(screen.getByTestId('row-spinner')).toBeOnTheScreen();
    await fireEvent.press(screen.getByTestId('row'));
    expect(onPress).not.toHaveBeenCalled();
  });

  it('SettingsRow with descriptionWidest renders one line', async () => {
    await render(
      <SettingsRow
        title="Whisper small"
        description="23 of 375 MB"
        descriptionWidest="375 of 375 MB"
      />,
    );

    const shown = screen.getByText('23 of 375 MB');
    expect(shown.props.numberOfLines).toBe(1);
    expect(screen.queryByText('375 of 375 MB')).toBeNull();
    expect(screen.getByText('375 of 375 MB', { includeHiddenElements: true })).toBeTruthy();
  });

  it('SettingsRow without descriptionWidest keeps its plain description', async () => {
    await render(<SettingsRow title="Whisper small" description="Ready" />);

    expect(screen.getAllByText('Ready', { includeHiddenElements: true })).toHaveLength(1);
  });
});
