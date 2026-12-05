import { Link } from 'react-router-dom';
import { Icon } from '../../components/icons';

function LockIcon() {
  return (
    <Icon size={28}>
      <rect x="5" y="11" width="14" height="9" rx="2" />
      <path d="M8 11V8a4 4 0 0 1 8 0v3" />
    </Icon>
  );
}

// W13: the whole page, for a first load that answers 404. Every cause looks the same, so it doesn't reveal whether the
// recording exists or who owns it.
export function NoAccess() {
  return (
    <div className="mx-auto mt-16 grid max-w-105 justify-items-center gap-3 panel p-8 text-center">
      <span className="text-ink-faint">
        <LockIcon />
      </span>
      <h1 className="text-lg font-bold text-ink">You don't have access to this recording</h1>
      <p className="text-ink-muted">
        It may have been unshared or deleted. Ask the person who sent you the link.
      </p>
      <Link
        to="/"
        className="w-full rounded-lg border border-edge-strong bg-panel px-3 py-2 font-semibold text-ink-muted"
      >
        Back to Recordings
      </Link>
    </div>
  );
}

// S20: a request after the page was open answered 404. Shown in place of the player and transcript.
export function AccessLost() {
  return (
    <section
      aria-label="No longer shared"
      role="alert"
      className="panel grid justify-items-start gap-3 p-6"
    >
      <span className="text-ink-faint">
        <LockIcon />
      </span>
      <h2 className="text-lg font-bold text-ink">You no longer have access</h2>
      <p className="text-ink-muted">
        It may have been unshared or deleted. Ask the person who sent you the link.
      </p>
      <Link
        to="/?owner=others"
        className="rounded-lg border border-edge-strong bg-panel px-3 py-2 font-semibold text-ink-muted"
      >
        Back to Recordings
      </Link>
    </section>
  );
}
