import type { ReactNode } from 'react';

export const KEYS_DIR = 'SCRIBEWORKS_VOICE_KEYS_DIR';

// The server's line, with the setting it names drawn as code.
function withCode(line: string) {
  const at = line.indexOf(KEYS_DIR);
  if (at < 0) return line;
  return (
    <>
      {line.slice(0, at)}
      <code className="rounded bg-panel px-1 py-px font-mono text-[11.5px] text-ink">
        {KEYS_DIR}
      </code>
      {line.slice(at + KEYS_DIR.length)}
    </>
  );
}

// A problem with the voice-key folder: there is none yet (W8c), or some prints can't be read with it (S8).
export function KeyBox({
  icon,
  title,
  line,
  testId,
}: {
  icon: ReactNode;
  title: string;
  line: string;
  testId: string;
}) {
  return (
    <div
      role="status"
      data-testid={testId}
      className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-2 gap-y-0.5 rounded-[10px] bg-danger-soft px-3 py-2.5 text-meta text-ink-dim"
    >
      <span className="mt-0.5 text-danger">{icon}</span>
      <b className="text-ink">{title}</b>
      <span className="col-start-2">{withCode(line)}</span>
    </div>
  );
}
