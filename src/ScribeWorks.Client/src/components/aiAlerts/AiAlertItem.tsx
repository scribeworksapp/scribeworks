import { Link } from 'react-router-dom';
import type { AiAlertView } from '../../api/aiTypes';
import { WarnIcon } from '../icons';

const AI_SETTINGS = '/settings/ai';

// One provider problem: an icon and words, with the action that fixes it.
export function AiAlertItem({ alert }: { alert: AiAlertView }) {
  return (
    <div
      role="alert"
      data-testid="ai-alert"
      data-code={alert.code}
      className="flex flex-wrap items-center justify-between gap-3 rounded-lg bg-danger-soft px-4 py-3 text-ink-muted"
    >
      <p className="flex items-start gap-2">
        <WarnIcon aria-hidden="true" className="mt-0.5 shrink-0 text-danger" />
        <span>
          <b className="text-ink">{alert.title}</b> {alert.detail}{' '}
          <span className="text-meta">{alert.since}</span>
        </span>
      </p>
      {alert.actionLabel && (
        <Link to={AI_SETTINGS} className="font-bold text-signal-text underline">
          {alert.actionLabel}
        </Link>
      )}
    </div>
  );
}
