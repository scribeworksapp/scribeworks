import { useState, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { ApiError } from '../../../api/client';
import { cleanupApi } from '../../../api/cleanup';
import type { CleanupAction, CleanupView } from '../../../api/cleanupTypes';
import { useToast } from '../../../components/Toast';

export type BannerActionProps = {
  action: CleanupAction;
  recordingId: string;
  isAdmin: boolean;
  modeMenu: ReactNode;
  // The view the server answers a started clean-up with.
  onStarted?: (view: CleanupView) => void;
};

// The one action a banner offers. Retry, Retry part and Clean up again post C-CL4; Clean up shows the mode menu;
// Set up an AI model is a link for admins and nothing for members.
export function BannerAction({
  action,
  recordingId,
  isAdmin,
  modeMenu,
  onStarted,
}: BannerActionProps) {
  const toast = useToast();
  const [busy, setBusy] = useState(false);

  if (action.kind === 'cleanUp') return <>{modeMenu}</>;
  if (action.kind === 'setUp') {
    return isAdmin ? (
      <Link to="/settings/summaries" className="btn-signal">
        {action.label}
      </Link>
    ) : null;
  }

  const run = async () => {
    setBusy(true);
    try {
      const view = await cleanupApi.run(
        recordingId,
        action.kind === 'retryPart' ? { partIndex: action.partIndex } : {},
      );
      onStarted?.(view);
    } catch (error) {
      toast.show({
        message: error instanceof ApiError ? error.message : "Couldn't start clean-up. Try again.",
      });
    } finally {
      setBusy(false);
    }
  };

  const button = (
    <button type="button" className="btn-ghost" disabled={busy} onClick={run}>
      {action.label}
    </button>
  );
  // A failed clean-up often means the AI model needs attention, so admins get the way to it.
  if (action.kind === 'retry' && isAdmin) {
    return (
      <span className="flex flex-wrap items-center gap-3">
        {button}
        <Link to="/settings/summaries" className="text-signal-text underline">
          Settings › Summaries
        </Link>
      </span>
    );
  }
  return button;
}
