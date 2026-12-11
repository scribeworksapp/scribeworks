import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import * as Clipboard from 'expo-clipboard';
import { LineActions } from './LineActions';

jest.mock('expo-clipboard', () => ({ setStringAsync: jest.fn(async () => true) }));

const line = { index: 2, startMs: 12_000, text: 'Run cube control get pods.' };

async function mount() {
  const onWriteAs = jest.fn();
  const onClose = jest.fn();
  await render(
    <LineActions line={line} serverId="srv-1" onWriteAs={onWriteAs} onClose={onClose} />,
  );
  return { onWriteAs, onClose };
}

describe('LineActions', () => {
  beforeEach(() => jest.clearAllMocks());

  it('long-press opens Copy, Add to vocabulary and Write as', async () => {
    await mount();

    expect(screen.getByRole('button', { name: 'Copy line' })).toBeOnTheScreen();
    expect(screen.getByRole('button', { name: 'Add to vocabulary' })).toBeOnTheScreen();
    expect(screen.getByRole('button', { name: 'Write as…' })).toBeOnTheScreen();
  });

  it('shows nothing while no line is chosen', async () => {
    await render(
      <LineActions line={null} serverId={undefined} onWriteAs={jest.fn()} onClose={jest.fn()} />,
    );

    expect(screen.queryByTestId('line-actions')).toBeNull();
  });

  it('LineActions: Copy line copies and closes', async () => {
    const { onClose } = await mount();
    await fireEvent.press(screen.getByRole('button', { name: 'Copy line' }));
    await waitFor(() => expect(onClose).toHaveBeenCalledTimes(1));
    expect(Clipboard.setStringAsync).toHaveBeenCalledWith(line.text);
  });

  it('Copy puts the line on the clipboard', async () => {
    const { onClose } = await mount();

    await fireEvent.press(screen.getByRole('button', { name: 'Copy line' }));

    expect(Clipboard.setStringAsync).toHaveBeenCalledWith(line.text);
    expect(onClose).toHaveBeenCalled();
  });

  it('Write as hands the line on without the add intent', async () => {
    const { onWriteAs } = await mount();

    await fireEvent.press(screen.getByRole('button', { name: 'Write as…' }));

    expect(onWriteAs).toHaveBeenCalledWith({ ...line, intent: undefined });
  });

  it('Add to vocabulary hands the line on with the add intent', async () => {
    const { onWriteAs } = await mount();

    await fireEvent.press(screen.getByRole('button', { name: 'Add to vocabulary' }));

    expect(onWriteAs).toHaveBeenCalledWith({ ...line, intent: 'add' });
  });
});
