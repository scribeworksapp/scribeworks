import type { ReactNode } from 'react';

type Props = {
  icon: ReactNode;
  title: string;
  // The server's line under the title (deletedLabel or remakeLabel). Empty when the title alone is enough.
  line?: string;
  action?: { label: string; onClick: () => void };
};

// The notice box for the states that stop a profile being used: off, deleted, make it again, sign again (S2, S3, S7).
export function VoiceNotice({ icon, title, line = '', action }: Props) {
  return (
    <div
      data-testid="voice-notice"
      className={`grid grid-cols-[auto_1fr] items-start gap-x-2 gap-y-1 rounded-xl p-3 ${
        action ? 'bg-wait-soft' : 'border border-edge-strong bg-ground'
      }`}
    >
      <span className={`mt-0.5 ${action ? 'text-wait' : 'text-ink-muted'}`}>{icon}</span>
      <div className="grid gap-1">
        <b className="text-ink">{title}</b>
        {line ? <p className="text-meta text-ink-dim">{line}</p> : null}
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
