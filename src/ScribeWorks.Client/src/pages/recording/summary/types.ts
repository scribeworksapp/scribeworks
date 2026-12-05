import type { SummaryCard } from '../../../api/summaryTypes';

// The card is lifted into the recording page; the pieces get it and report a replacement through onCard.
export type SummaryMode = 'view' | 'edit' | 'history';

export type CardProps = { card: SummaryCard; onCard: (card: SummaryCard) => void };
