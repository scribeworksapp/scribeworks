import type { ReactNode } from 'react';

type Props = {
  icon: ReactNode;
  title: string;
  // The server's line under the title (offLabel, deletedLabel, remakeLabel or reconsentLabel).
  line: string;
  action?: { label: string; onClick: () => void };
};

// The notice box for the states that stop a profile being used: off, deleted, make it again, sign again (S2, S3, S7).
export function VoiceNotice({ icon, title, line, action }: Props) {
  return (
    <div
      data-testid="voice-notice"
      className="panel grid grid-cols-[auto_1fr] items-start gap-x-3 gap-y-1 bg-ground p-4"
    >
      <span className="mt-0.5 text-ink-muted">{icon}</span>
      <div className="grid gap-1">
        <b className="text-ink">{title}</b>
        <p className="text-meta text-ink-muted">{line}</p>
        {action && (
          <div className="mt-2">
            <button type="button" className="btn-signal" onClick={action.onClick}>
              {action.label}
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
