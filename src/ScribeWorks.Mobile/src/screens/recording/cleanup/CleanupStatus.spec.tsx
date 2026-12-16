import { fireEvent, render, screen } from '@testing-library/react-native';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { CleanupView } from '../../../core/cleanup/types';
import { CleanupStatus } from './CleanupStatus';

const golden = (name: string): CleanupView =>
  JSON.parse(
    readFileSync(join(__dirname, '../../../../../contracts/cleanup', `${name}.json`), 'utf8'),
  ) as CleanupView;

async function show(
  view: CleanupView | null,
  over: { onPickMode?: jest.Mock; onExplain?: jest.Mock } = {},
) {
  const onPickMode = over.onPickMode ?? jest.fn();
  const onExplain = over.onExplain ?? jest.fn();
  await render(<CleanupStatus view={view} onPickMode={onPickMode} onExplain={onExplain} />);
  return { onPickMode, onExplain };
}

// What needs doing about clean-up (Retry, Clean up again) is the page's banner: see recordingNotices.test.ts and
// RecordingNotices.spec.tsx. This is the quiet label at the end of the tab row.
describe('CleanupStatus', () => {
  it("an unknown default mode with no card shows the server's label", async () => {
    const view = golden('cleanup-ready');
    await show({
      ...view,
      mode: null,
      defaultMode: 'unknown',
      card: null,
      modes: [
        ...view.modes.map((m) => ({ ...m, isDefault: false })),
        { id: 'unknown', label: 'Brisk', description: 'New.', isDefault: true },
      ],
    });
    expect(screen.getByLabelText('Clean-up mode: Brisk')).toBeOnTheScreen();
  });

  it('shows nothing until the view has loaded', async () => {
    await show(null);
    expect(screen.queryByTestId('cleanup-status')).toBeNull();
  });

  it.each(['cleanup-none', 'cleanup-off', 'cleanup-failed'])(
    '%s: no label, the banner says it',
    async (name) => {
      await show(golden(name));
      expect(screen.queryByTestId('cleanup-pill')).toBeNull();
      expect(screen.queryByLabelText(/Clean-up mode/)).toBeNull();
    },
  );

  it('notSetUp: a quiet label that explains itself on tap, with no mode menu', async () => {
    const { onExplain } = await show(golden('cleanup-not-set-up'));
    expect(screen.getByText('Not set up')).toBeOnTheScreen();
    expect(screen.queryByLabelText(/Clean-up mode/)).toBeNull();
    await fireEvent.press(screen.getByText('Not set up'));
    expect(onExplain).toHaveBeenCalledWith(expect.stringMatching(/admin needs to add an AI model/));
  });

  it.each(['cleanup-queued', 'cleanup-running'])(
    '%s: no label, the status line says it',
    async (name) => {
      await show(golden(name));
      expect(screen.queryByTestId('cleanup-pill')).toBeNull();
      expect(screen.queryByLabelText(/Clean-up mode/)).toBeNull();
    },
  );

  it('ready: shows the mode label', async () => {
    await show(golden('cleanup-ready'));
    expect(screen.getByText('Cleaned · Light')).toBeOnTheScreen();
  });

  it('kept raw: the label says how many', async () => {
    const view = golden('cleanup-kept-raw');
    await show(view);
    expect(screen.getByTestId('cleanup-pill')).toHaveTextContent(view.banner!.title);
  });

  it('the label opens the mode menu', async () => {
    const { onPickMode } = await show(golden('cleanup-ready'));
    await fireEvent.press(screen.getByLabelText(/Clean-up mode/));
    expect(onPickMode).toHaveBeenCalled();
  });

  it('shows the error of a failed start', async () => {
    await render(
      <CleanupStatus
        view={golden('cleanup-ready')}
        onPickMode={jest.fn()}
        onExplain={jest.fn()}
        error="Nope"
      />,
    );
    expect(screen.getByTestId('cleanup-error')).toHaveTextContent('Nope');
  });
});

describe('CleanupStatus with a state this build does not know', () => {
  it("shows the server's pill label and offers no mode menu", async () => {
    const view = {
      ...golden('cleanup-ready'),
      state: 'unknown' as const,
      pillLabel: 'Cleaned · v2',
    };
    const { onPickMode } = await show(view);
    expect(screen.getByText('Cleaned · v2')).toBeOnTheScreen();
    expect(screen.queryByLabelText(/Clean-up mode/)).toBeNull();
    expect(onPickMode).not.toHaveBeenCalled();
  });
});
