import { render, screen } from '@testing-library/react-native';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { SummaryCard } from '../../../core/summary/types';
import { SummaryTab } from './SummaryTab';

const ready = JSON.parse(
  readFileSync(
    join(__dirname, '../../../../../contracts/summaries/summary-card-ready.json'),
    'utf8',
  ),
) as SummaryCard;

describe('SummaryTab', () => {
  it('SummaryTab_WhenReadOnly_ShouldShowReadOnly', async () => {
    await render(
      <SummaryTab serverId="srv-1" card={ready} loading={false} onSeek={jest.fn()} readOnly />,
    );
    expect(screen.getByText('Read only')).toBeOnTheScreen();
  });

  it('SummaryTab_WhenNotReadOnly_ShouldNotShowReadOnly', async () => {
    await render(<SummaryTab serverId="srv-1" card={ready} loading={false} onSeek={jest.fn()} />);
    expect(screen.queryByText('Read only')).toBeNull();
    expect(screen.getByText(/The team agreed to ship/)).toBeOnTheScreen();
  });
});
