import { render, screen } from '@testing-library/react-native';
import type { PipelineStage } from '../core/recordings/types';
import { StatePill, stageLabels } from './StatePill';

const stages = Object.keys(stageLabels) as PipelineStage[];

describe('StatePill', () => {
  it.each(stages)('every stage has a word: %s', async (stage) => {
    await render(<StatePill stage={stage} />);

    expect(screen.getByText(new RegExp(stageLabels[stage]))).toBeOnTheScreen();
    expect(stageLabels[stage].trim()).not.toBe('');
  });

  it('covers every pipeline stage', () => {
    expect(stages).toHaveLength(10);
  });

  it('StatePill: shows the percentage while transcribing', async () => {
    await render(<StatePill stage="transcribing" progress={0.63} />);

    expect(screen.getByText('Transcribing 63%')).toBeOnTheScreen();
  });
});
