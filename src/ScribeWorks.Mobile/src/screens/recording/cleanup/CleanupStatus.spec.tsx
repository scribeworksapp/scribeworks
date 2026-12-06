import { fireEvent, render, screen } from '@testing-library/react-native';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { CleanupView } from '../../../core/cleanup/types';
import { createFakeRecordingsApi } from '../../../core/upload/fakeUpload';
import { createFakeSessionStore } from '../../../core/session/fakeSessionStore';
import { ServicesProvider } from '../../../services/ServicesProvider';
import { CleanupStatus } from './CleanupStatus';
import { useCleanup } from './useCleanup';

const golden = (name: string): CleanupView =>
  JSON.parse(
    readFileSync(join(__dirname, '../../../../../contracts/cleanup', `${name}.json`), 'utf8'),
  ) as CleanupView;

async function show(
  view: CleanupView | null,
  over: { onAction?: jest.Mock; onPickMode?: jest.Mock } = {},
) {
  const onAction = over.onAction ?? jest.fn();
  const onPickMode = over.onPickMode ?? jest.fn();
  await render(<CleanupStatus view={view} onAction={onAction} onPickMode={onPickMode} />);
  return { onAction, onPickMode };
}

describe('CleanupStatus', () => {
  it('shows nothing until the view has loaded', async () => {
    await show(null);
    expect(screen.queryByTestId('cleanup-status')).toBeNull();
  });

  it('none: says not cleaned up and offers the mode menu', async () => {
    await show(golden('cleanup-none'));
    expect(screen.getByTestId('cleanup-pill')).toHaveTextContent('Not cleaned up');
    expect(screen.getByLabelText(/Clean-up mode/)).toBeOnTheScreen();
  });

  it('off: offers Clean up', async () => {
    const { onAction } = await show(golden('cleanup-off'));
    expect(screen.getByText('Clean-up off')).toBeOnTheScreen();
    await fireEvent.press(screen.getByText(/^Clean up/));
    expect(onAction).toHaveBeenCalledWith(expect.objectContaining({ kind: 'cleanUp' }));
  });

  it('notSetUp: says so and has no button and no mode menu', async () => {
    await show(golden('cleanup-not-set-up'));
    expect(screen.getByText('Not set up')).toBeOnTheScreen();
    expect(screen.queryByLabelText(/Clean-up mode/)).toBeNull();
    expect(screen.queryByRole('button')).toBeNull();
  });

  it.each(['cleanup-queued', 'cleanup-running'])(
    '%s: shows the pill and the banner, no actions',
    async (name) => {
      const view = golden(name);
      await show(view);
      expect(screen.getByTestId('cleanup-pill')).toHaveTextContent(view.pillLabel);
      expect(screen.getByTestId('cleanup-banner')).toHaveTextContent(view.banner!.title, {
        exact: false,
      });
      expect(screen.queryByLabelText(/Clean-up mode/)).toBeNull();
    },
  );

  it('ready: shows the mode and no banner', async () => {
    await show(golden('cleanup-ready'));
    expect(screen.getByText('Cleaned · Light')).toBeOnTheScreen();
    expect(screen.getByText('Light ▾')).toBeOnTheScreen();
    expect(screen.queryByTestId('cleanup-banner')).toBeNull();
  });

  it('kept raw: explains it with no button', async () => {
    const view = golden('cleanup-kept-raw');
    await show(view);
    expect(screen.getByTestId('cleanup-banner')).toHaveTextContent(view.banner!.title, {
      exact: false,
    });
    expect(screen.queryByText('Retry')).toBeNull();
  });

  it('vocabulary changed: Clean up again is offered', async () => {
    const { onAction } = await show(golden('cleanup-vocabulary-changed'));
    await fireEvent.press(screen.getByText('Clean up again'));
    expect(onAction).toHaveBeenCalledWith(expect.objectContaining({ kind: 'cleanUpAgain' }));
  });

  it('partial: Retry part carries the failed part', async () => {
    const { onAction } = await show(golden('cleanup-partial'));
    await fireEvent.press(screen.getByText('Retry part'));
    expect(onAction).toHaveBeenCalledWith(expect.objectContaining({ kind: 'retryPart' }));
  });

  it('failed: shows Retry', async () => {
    const { onAction } = await show(golden('cleanup-failed'));
    expect(screen.getByTestId('cleanup-pill')).toHaveTextContent('Clean-up failed');
    await fireEvent.press(screen.getByText('Retry'));
    expect(onAction).toHaveBeenCalledWith(expect.objectContaining({ kind: 'retry' }));
  });

  it('the mode button opens the mode menu', async () => {
    const { onPickMode } = await show(golden('cleanup-ready'));
    await fireEvent.press(screen.getByLabelText(/Clean-up mode/));
    expect(onPickMode).toHaveBeenCalled();
  });

  it('shows the error of a failed start', async () => {
    await render(
      <CleanupStatus
        view={golden('cleanup-failed')}
        onAction={jest.fn()}
        onPickMode={jest.fn()}
        error="Nope"
      />,
    );
    expect(screen.getByTestId('cleanup-error')).toHaveTextContent('Nope');
  });
});

// The screen's wiring of the banner button to the hook: Retry has no part index, so it posts with no body.
function Harness() {
  const cleanup = useCleanup('srv-1', true);
  return (
    <CleanupStatus
      view={cleanup.view}
      onAction={(a) =>
        void cleanup.start(a.partIndex === null ? undefined : { partIndex: a.partIndex })
      }
      onPickMode={() => undefined}
    />
  );
}

describe('CleanupStatus with useCleanup', () => {
  it('Retry posts with no body', async () => {
    const api = createFakeRecordingsApi();
    api.cleanups.set('srv-1', golden('cleanup-failed'));
    await render(
      <ServicesProvider overrides={{ api, session: createFakeSessionStore() }}>
        <Harness />
      </ServicesProvider>,
    );
    await fireEvent.press(await screen.findByText('Retry'));
    await screen.findByTestId('cleanup-pill');
    expect(api.startedCleanups).toEqual([{ serverId: 'srv-1', request: {} }]);
  });
});
