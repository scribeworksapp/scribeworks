import type { ReactNode } from 'react';

// The server's line, with each setting it names drawn as code.
function withCode(line: string) {
  return line.split(/(SCRIBEWORKS_[A-Z0-9_]+)/).map((part, index) =>
    index % 2 === 1 ? (
      <code key={part} className="rounded bg-panel px-1 py-px font-mono text-[11.5px] text-ink">
        {part}
      </code>
    ) : (
      part
    ),
  );
}

// A problem with the voice keys: there is nowhere to keep them yet (W8c), or some prints can't be read with it (S8).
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
