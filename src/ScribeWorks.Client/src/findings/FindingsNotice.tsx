import { useContext } from 'react';
import { Link } from 'react-router-dom';
import { FindingsContext } from './FindingsContext';

// Tells the admins once that features are counted. Either answer puts it away for all of them.
export function FindingsNotice() {
  const { tellAdmin, noticeSeen } = useContext(FindingsContext);
  if (!tellAdmin) return null;
  return (
    <section
      aria-labelledby="findings-notice-title"
      data-testid="findings-notice"
      className="panel mb-4 flex flex-wrap items-center justify-between gap-4 px-5 py-4"
    >
      <div className="grid gap-0.5">
        <h2 id="findings-notice-title" className="font-bold text-ink">
          ScribeWorks counts which features are used
        </h2>
        <p className="text-meta text-ink-muted">
          The counts go to the people who make ScribeWorks. Recordings, transcripts, names and email
          addresses are never sent. You can turn it off for this server.
        </p>
      </div>
      <div className="flex items-center gap-4">
        <Link
          to="/settings/feature-counts"
          onClick={noticeSeen}
          className="text-sm font-bold text-signal-text"
        >
          What is sent
        </Link>
        <button type="button" className="btn-ghost" onClick={noticeSeen}>
          OK
        </button>
      </div>
    </section>
  );
}
