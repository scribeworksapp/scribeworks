import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { CleanupView } from '../../../core/cleanup/types';
import { ApiFailure } from '../../../core/upload/RecordingsApi';
import { createFakeRecordingsApi } from '../../../core/upload/fakeUpload';
import { createFakeSessionStore } from '../../../core/session/fakeSessionStore';
import { ServicesProvider } from '../../../services/ServicesProvider';
import { ModeSheet } from './ModeSheet';
import { useCleanup } from './useCleanup';

const ready = JSON.parse(
  readFileSync(join(__dirname, '../../../../../contracts/cleanup/cleanup-ready.json'), 'utf8'),
) as CleanupView;

function Wired({ onClose }: { onClose: () => void }) {
  const cleanup = useCleanup('srv-1', true);
  return (
    <ModeSheet
      open
      view={cleanup.view}
      onPick={(mode) => cleanup.start({ mode })}
      onClose={onClose}
    />
  );
}

async function setup(api = createFakeRecordingsApi()) {
  api.cleanups.set('srv-1', ready);
  const onClose = jest.fn();
  await render(
    <ServicesProvider overrides={{ api, session: createFakeSessionStore() }}>
      <Wired onClose={onClose} />
    </ServicesProvider>,
  );
  await screen.findByLabelText('Verbatim');
  return { api, onClose };
}

describe('ModeSheet', () => {
  it('shows the three modes with the default marked', async () => {
    await setup();
    expect(screen.getByText('Light · your default')).toBeOnTheScreen();
    expect(screen.getByLabelText('Polished')).toBeOnTheScreen();
  });

  it('picking Verbatim posts mode verbatim', async () => {
    const { api, onClose } = await setup();
    await fireEvent.press(screen.getByLabelText('Verbatim'));
    await waitFor(() => expect(onClose).toHaveBeenCalled());
    expect(api.startedCleanups).toEqual([{ serverId: 'srv-1', request: { mode: 'verbatim' } }]);
  });

  it('a failed post shows the error and keeps the sheet open', async () => {
    const api = createFakeRecordingsApi();
    jest.spyOn(api, 'startCleanup').mockRejectedValue(new ApiFailure('client', 409));
    const { onClose } = await setup(api);
    await fireEvent.press(screen.getByLabelText('Polished'));
    expect(await screen.findByTestId('cleanup-mode-error')).toHaveTextContent(
      'No AI model is set up on your server yet.',
    );
    expect(onClose).not.toHaveBeenCalled();
  });

  it('ModeSheet: picking a mode ticks it', async () => {
    const view = { ...ready, mode: 'verbatim' as const };
    await render(<ModeSheet open view={view} onPick={jest.fn()} onClose={jest.fn()} />);
    expect(screen.getByRole('radio', { name: 'Verbatim' }).props.accessibilityState.selected).toBe(
      true,
    );
    expect(screen.getByRole('radio', { name: 'Polished' }).props.accessibilityState.selected).toBe(
      false,
    );
  });

  it('renders nothing when closed', async () => {
    await render(<ModeSheet open={false} view={ready} onPick={jest.fn()} onClose={jest.fn()} />);
    expect(screen.queryByTestId('cleanup-mode-sheet')).toBeNull();
  });
});

describe('ModeSheet with a mode this build does not know', () => {
  it('ticks nothing and offers only the modes it can send', async () => {
    const view = {
      ...ready,
      mode: 'unknown' as const,
      modes: [...ready.modes, { ...ready.modes[0], id: 'unknown' as const, label: 'Formal' }],
    };
    await render(<ModeSheet open view={view} onPick={jest.fn()} onClose={jest.fn()} />);
    expect(screen.queryByRole('radio', { name: 'Formal' })).toBeNull();
    for (const name of ['Verbatim', 'Light · your default', 'Polished']) {
      expect(screen.getByRole('radio', { name }).props.accessibilityState.selected).toBe(false);
    }
  });
});
