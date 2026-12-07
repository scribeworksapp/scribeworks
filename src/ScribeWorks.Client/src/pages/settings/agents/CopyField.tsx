import { useEffect, useRef, useState } from 'react';

// A value in a box with a Copy button. After a copy the button says "Copied" for a moment. The value is the thing
// copied, so a multi-line snippet keeps its line breaks.
export function CopyField({
  label,
  value,
  multiline = false,
}: {
  label: string;
  value: string;
  multiline?: boolean;
}) {
  const [state, setState] = useState<'idle' | 'copied' | 'failed'>('idle');
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(value);
      setState('copied');
    } catch {
      setState('failed');
    }
    clearTimeout(timer.current);
    timer.current = setTimeout(() => setState('idle'), 2000);
  };

  return (
    <div
      data-testid="copy-field"
      className="flex items-start justify-between gap-3 rounded-panel border border-edge bg-ground px-3 py-2"
    >
      {multiline ? (
        <pre aria-label={label} className="overflow-x-auto font-mono text-meta text-ink">
          {value}
        </pre>
      ) : (
        <code
          aria-label={label}
          className="break-words [overflow-wrap:anywhere] font-mono text-meta text-ink"
        >
          {value}
        </code>
      )}
      <button
        type="button"
        className="btn-ghost shrink-0"
        aria-label={`Copy ${label}`}
        onClick={() => void copy()}
      >
        {state === 'copied' ? 'Copied' : state === 'failed' ? "Couldn't copy" : 'Copy'}
      </button>
      <span role="status" className="sr-only">
        {state === 'copied' ? 'Copied' : state === 'failed' ? "Couldn't copy" : ''}
      </span>
    </div>
  );
}
