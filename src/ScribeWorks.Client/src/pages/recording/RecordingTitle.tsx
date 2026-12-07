import { useState } from 'react';
import { useParams } from 'react-router-dom';
import type { SummaryCard } from '../../api/summaryTypes';
import { useToast } from '../../components/Toast';
import { RenameTitle } from './RenameTitle';
import { SuggestedTitle } from './SuggestedTitle';

type Props = {
  title: string;
  // The page's live summary card and its setter; the suggested-title strip reads and updates them.
  summary: SummaryCard;
  viewer: boolean;
  onSave: (title: string) => Promise<void>;
  onCard: (card: SummaryCard) => void;
};

// The recording's title: editable for the owner, plain for a viewer. The owner also gets the summary's
// suggested title (when the server sends one) to use, edit first, or dismiss.
export function RecordingTitle({ title, summary, viewer, onSave, onCard }: Props) {
  const { id = '' } = useParams();
  const toast = useToast();
  const [editing, setEditing] = useState<string | null>(null);

  if (viewer) return <h1 className="page-title">{title}</h1>;

  // The suggestion is spent once the title changes (D18, D24), so the strip goes with the rename.
  async function save(next: string) {
    await onSave(next);
    onCard({ ...summary, suggestedTitle: null });
  }

  async function use(suggestion: string) {
    const old = title;
    await save(suggestion);
    toast.show({
      message: `Renamed from “${old}”`,
      action: {
        label: 'Undo',
        onClick: () =>
          void onSave(old).catch((e: unknown) =>
            toast.show({ message: e instanceof Error ? e.message : 'Undo failed' }),
          ),
      },
    });
  }

  return (
    <div className="grid min-w-0 flex-1 gap-3">
      {editing !== null ? (
        <RenameTitle
          key="edit"
          title={title}
          initialDraft={editing}
          onSave={save}
          onClose={() => setEditing(null)}
        />
      ) : (
        <RenameTitle key="plain" title={title} onSave={save} />
      )}
      {editing === null && summary.suggestedTitle && (
        <SuggestedTitle
          recordingId={id}
          suggestion={summary.suggestedTitle}
          onUse={use}
          onEdit={setEditing}
          onCard={onCard}
        />
      )}
    </div>
  );
}
