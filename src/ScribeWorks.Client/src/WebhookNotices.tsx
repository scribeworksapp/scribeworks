import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { webhooksApi } from './api/webhooks';
import type { Notice } from './api/webhooksTypes';

// S10: a banner on every page for each webhook that was turned off. It reads the notices once when the shell mounts.
// Opening the log or closing a banner marks the notice seen and removes it. No notices, or a failed read: nothing.
export function WebhookNotices() {
  const [notices, setNotices] = useState<Notice[]>([]);

  useEffect(() => {
    let mounted = true;
    webhooksApi.notices().then(
      (view) => {
        if (mounted) setNotices(view.notices);
      },
      () => {},
    );
    return () => {
      mounted = false;
    };
  }, []);

  const dismiss = (id: string) => {
    setNotices((current) => current.filter((n) => n.id !== id));
    webhooksApi.seen(id).catch(() => {});
  };

  if (notices.length === 0) return null;
  return (
    <div className="mb-4 grid gap-3">
      {notices.map((notice) => (
        <div
          key={notice.id}
          role="alert"
          data-testid="webhook-notice"
          className="overflow-hidden rounded-panel border border-danger bg-panel text-ink"
        >
          <div className="flex items-start justify-between gap-4 border-b border-edge bg-ground px-5 py-3">
            <div className="grid gap-0.5">
              <p className="font-bold">{notice.title}</p>
              <p className="text-meta text-ink-muted">From ScribeWorks · {window.location.host}</p>
            </div>
            <button
              type="button"
              aria-label={`Close: ${notice.title}`}
              onClick={() => dismiss(notice.id)}
              className="px-2 text-lg font-bold text-ink-muted"
            >
              ×
            </button>
          </div>
          <div className="grid gap-2 px-5 py-4">
            <p>{notice.text}</p>
            <Link
              to={notice.logUrl}
              onClick={() => dismiss(notice.id)}
              className="font-bold text-signal-text"
            >
              Open the delivery log
            </Link>
          </div>
        </div>
      ))}
    </div>
  );
}
