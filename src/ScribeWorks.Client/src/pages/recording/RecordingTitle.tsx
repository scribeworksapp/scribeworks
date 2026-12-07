import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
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
  // Where the strip goes (the page's slot under the meta line). Left out, it sits under the title; null until the slot
  // has mounted.
  stripSlot?: HTMLElement | null;
};

// The recording's title: editable for the owner, plain for a viewer. The owner also gets the summary's
// suggested title (when the server sends one) to use, edit first, or dismiss.
export function RecordingTitle({ title, summary, viewer, onSave, onCard, stripSlot }: Props) {
  const { id = '' } = useParams();
  const toast = useToast();
  const [editing, setEditing] = useState<string | null>(null);
  // The pencil's editor is open.
  const [renaming, setRenaming] = useState(false);
  // The newest card the page gave us: a rename can finish after the page has read a fresher one.
  const latest = useRef(summary);
  useEffect(() => {
    latest.current = summary;
  }, [summary]);

  if (viewer) return <h1 className="page-title">{title}</h1>;

  // The suggestion is spent once the title changes (D18, D24), so the strip goes with the rename.
  async function save(next: string) {
    await onSave(next);
    const card = latest.current;
    if (card.suggestedTitle) onCard({ ...card, suggestedTitle: null });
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

  const strip =
    editing === null && !renaming && summary.suggestedTitle ? (
      <SuggestedTitle
        recordingId={id}
        suggestion={summary.suggestedTitle}
        onUse={use}
        onEdit={setEditing}
        onCard={onCard}
      />
    ) : null;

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
        <RenameTitle
          key="plain"
          title={title}
          onSave={save}
          onOpen={() => setRenaming(true)}
          onClose={() => setRenaming(false)}
        />
      )}
      {strip && stripSlot !== undefined && stripSlot !== null
        ? createPortal(strip, stripSlot)
        : null}
      {strip && stripSlot === undefined ? strip : null}
    </div>
  );
}
