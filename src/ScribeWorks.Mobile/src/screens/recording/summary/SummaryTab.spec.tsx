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

describe('SummaryTab tags', () => {
  const tags = [
    { id: 't1', name: 'Acme rollout', colour: '#1d76db' },
    { id: 't2', name: 'Budget', colour: '#5b6b1a' },
  ];
  const show = (card: SummaryCard) =>
    render(<SummaryTab serverId="srv-1" card={card} loading={false} onSeek={jest.fn()} />);

  it('tags come first in a ready summary', async () => {
    await show({ ...ready, tags });
    expect(screen.getByLabelText('Tags: Acme rollout, Budget')).toBeOnTheScreen();
    const tree = JSON.stringify(screen.toJSON());
    expect(tree.indexOf('Acme rollout')).toBeLessThan(tree.indexOf('The team agreed to ship'));
  });

  it('tags show when the recording is too short', async () => {
    await show({ ...ready, state: 'tooShort', stateLabel: 'Too short to summarise', tags });
    const tree = JSON.stringify(screen.toJSON());
    expect(tree.indexOf('Budget')).toBeLessThan(tree.indexOf('Too short to summarise'));
  });

  it('tags show while a summary is being written', async () => {
    await show({ ...ready, state: 'summarising', tags });
    expect(screen.getByLabelText('Tags: Acme rollout, Budget')).toBeOnTheScreen();
  });

  it.each([
    ['null', null],
    ['missing', undefined],
    ['empty', []],
  ])('nothing shows for null, missing or empty tags (%s)', async (_name, value) => {
    const card = { ...ready, tags: value } as SummaryCard;
    if (value === undefined) delete card.tags;
    await show(card);
    expect(screen.queryByTestId('summary-tags')).toBeNull();
  });
});
