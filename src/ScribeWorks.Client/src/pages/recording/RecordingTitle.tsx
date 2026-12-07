import type { SummaryCard } from '../../api/summaryTypes';
import { RenameTitle } from './RenameTitle';

type Props = {
  title: string;
  // The page's live summary card and its setter; the suggested-title strip reads and updates them.
  summary: SummaryCard;
  viewer: boolean;
  onSave: (title: string) => Promise<void>;
  onCard: (card: SummaryCard) => void;
};

// The recording's title: editable for the owner, plain for a viewer.
export function RecordingTitle({ title, viewer, onSave }: Props) {
  if (viewer) return <h1 className="page-title">{title}</h1>;
  return <RenameTitle title={title} onSave={onSave} />;
}
