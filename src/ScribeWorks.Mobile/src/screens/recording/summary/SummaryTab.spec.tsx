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

  it('SummaryTab: the owner sees when it was made and where to change it on one line at the end (P4d)', async () => {
    await render(<SummaryTab serverId="srv-1" card={ready} loading={false} onSeek={jest.fn()} />);
    expect(screen.getByTestId('summary-footer')).toHaveTextContent(
      `${ready.madeLabel} · edit or change the template on the web`,
    );
  });

  it('SummaryTab: a viewer sees when it was made at the top, with no footer', async () => {
    await render(
      <SummaryTab serverId="srv-1" card={ready} loading={false} onSeek={jest.fn()} readOnly />,
    );
    expect(screen.getByText(ready.madeLabel!)).toBeOnTheScreen();
    expect(screen.queryByTestId('summary-footer')).toBeNull();
  });
});

describe('SummaryTab with a state this build does not know', () => {
  it("SummaryTab shows the server's label for an unknown state", async () => {
    const card: SummaryCard = {
      ...ready,
      state: 'unknown',
      stateLabel: 'Checking quality',
      stateDetail: 'This takes a minute.',
    };
    await render(<SummaryTab serverId="srv-1" card={card} loading={false} onSeek={jest.fn()} />);
    expect(screen.getByText('Checking quality')).toBeOnTheScreen();
    expect(screen.getByText('This takes a minute.')).toBeOnTheScreen();
    expect(screen.queryByText(/The team agreed to ship/)).toBeNull();
    expect(screen.queryByRole('button')).toBeNull();
  });
});
