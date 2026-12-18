import { render, screen } from '@testing-library/react-native';
import { StyleSheet } from 'react-native';
import type { PipelineStage, ServerRun } from '../core/recordings/types';
import { StatePill, stageLabels } from './StatePill';

const stages = Object.keys(stageLabels) as PipelineStage[];

describe('StatePill', () => {
  it.each(stages)('every stage has a word: %s', async (stage) => {
    await render(<StatePill stage={stage} />);

    expect(screen.getByText(new RegExp(stageLabels[stage]))).toBeOnTheScreen();
    expect(stageLabels[stage].trim()).not.toBe('');
  });

  it('covers every pipeline stage', () => {
    expect(stages).toHaveLength(13);
  });

  it('statePill_PausedHot', async () => {
    await render(<StatePill stage="paused_hot" progress={0.4} />);

    expect(screen.getByText('Paused · phone hot')).toBeOnTheScreen();
  });

  it('StatePill: shows the percentage while transcribing', async () => {
    await render(<StatePill stage="transcribing" progress={0.63} />);

    expect(screen.getByText('Transcribing 63%')).toBeOnTheScreen();
  });

  it('says Waiting for model for a queued or transcribing recording without the model', async () => {
    await render(<StatePill stage="transcribing" progress={0.5} waitingForModel />);

    expect(screen.getByText('Waiting for model')).toBeOnTheScreen();
  });

  it('keeps the stage word for stages the model does not hold up', async () => {
    await render(<StatePill stage="uploading" waitingForModel />);

    expect(screen.getByText('Uploading')).toBeOnTheScreen();
  });

  it('says Upload failed when the upload failed, and plain Failed otherwise', async () => {
    await render(<StatePill stage="failed" failedIn="upload" />);
    expect(screen.getByText('Upload failed')).toBeOnTheScreen();

    await render(<StatePill stage="failed" failedIn="transcribe" />);
    expect(screen.getByText('Failed')).toBeOnTheScreen();
  });
});

describe('StatePill layout (SCR-317)', () => {
  it('never shrinks below its label', async () => {
    await render(<StatePill stage="failed" />);

    expect(StyleSheet.flatten(screen.getByTestId('state-pill-failed').props.style).flexShrink).toBe(
      0,
    );
  });

  it('StatePill keeps the same widest text across progress values', async () => {
    const widest = async (progress: number) => {
      const { unmount } = await render(<StatePill stage="transcribing" progress={progress} />);
      const sizer = screen.getByText('Transcribing 100%', { includeHiddenElements: true });
      const text = sizer.props.children;
      await unmount();
      return text;
    };

    expect(await widest(0)).toBe('Transcribing 100%');
    expect(await widest(0.06)).toBe('Transcribing 100%');
    expect(await widest(0.45)).toBe('Transcribing 100%');
    expect(await widest(1)).toBe('Transcribing 100%');
  });

  it('a pill without progress is as wide as its label', async () => {
    await render(<StatePill stage="queued" />);

    expect(screen.getAllByText('Queued', { includeHiddenElements: true })).toHaveLength(2);
    expect(screen.queryByText(/100%/, { includeHiddenElements: true })).toBeNull();
  });

  it('an uploading pill without progress is as wide as its label', async () => {
    await render(<StatePill stage="uploading" />);

    expect(screen.getAllByText('Uploading', { includeHiddenElements: true })).toHaveLength(2);
    expect(screen.queryByText(/100%/, { includeHiddenElements: true })).toBeNull();
  });

  it('an uploading pill given a progress still reserves its 100% text', async () => {
    await render(<StatePill stage="uploading" progress={0.4} />);

    expect(screen.getByText('Uploading 100%', { includeHiddenElements: true })).toBeTruthy();
  });
});

describe('StatePill on the server', () => {
  const server = (state: string, progressPct: number | null): ServerRun => ({
    state: state as ServerRun['state'],
    progressPct,
  });

  it.each([
    ['running', 62, 'Server 62%'],
    ['running', null, 'Server'],
    ['running', 0, 'Server'],
    ['running', 0.4, 'Server'],
    ['running', -5, 'Server'],
    ['running', NaN, 'Server'],
    ['running', 120, 'Server 100%'],
    ['queued', null, 'Queued on server'],
    ['waiting_audio', null, 'Queued on server'],
    ['done', 100, 'Queued on server'],
    ['none', null, 'Queued on server'],
    ['something_new', null, 'Queued on server'],
  ])('%s at %s reads %s', async (state, pct, text) => {
    await render(<StatePill stage="on_server" server={server(state, pct)} forServer />);

    expect(screen.getByText(text)).toBeOnTheScreen();
  });

  it('shows Queued on server while the row has no server answer yet', async () => {
    await render(<StatePill stage="on_server" forServer />);

    expect(screen.getByText('Queued on server')).toBeOnTheScreen();
  });

  it('reads the percent out', async () => {
    await render(<StatePill stage="on_server" server={server('running', 62)} forServer />);

    // On the text itself: a focusable pill inside the pressable row would drop out of the row's own name.
    expect(screen.getByText('Server 62%')).toHaveProp(
      'accessibilityLabel',
      'Transcribing on the server, 62 percent',
    );
    expect(screen.getByTestId('state-pill-on_server')).not.toHaveProp('accessible', true);
  });

  it('a queued row for the server waits to upload, a phone row stays Queued', async () => {
    const { rerender } = await render(<StatePill stage="queued" forServer />);
    expect(screen.getByText('Waiting to upload')).toBeOnTheScreen();

    await rerender(<StatePill stage="queued" />);
    expect(screen.getByText('Queued')).toBeOnTheScreen();
  });

  it('never says Waiting for model for a server row', async () => {
    await render(<StatePill stage="queued" forServer waitingForModel />);

    expect(screen.queryByText('Waiting for model')).toBeNull();
  });
});
