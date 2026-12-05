import { useState } from 'react';

export function CopyButton({ text, label, name }: { text: string; label: string; name: string }) {
  const [copied, setCopied] = useState(false);
  const [failed, setFailed] = useState(false);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      setFailed(false);
    } catch {
      setCopied(false);
      setFailed(true);
    }
  };
  return (
    <>
      <button
        type="button"
        aria-label={name}
        onClick={copy}
        className="shrink-0 rounded-lg border border-edge-strong px-3 py-1.5 text-sm text-ink hover:bg-ground"
      >
        {copied ? (
          '✓ Copied'
        ) : failed ? (
          'Copy failed'
        ) : (
          <span className="inline-flex items-center gap-1.5">
            <svg
              aria-hidden="true"
              width="14"
              height="14"
              viewBox="0 0 16 16"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.5"
            >
              <rect x="5.5" y="5.5" width="8" height="8" rx="1.5" />
              <path d="M10.5 3.5v-.5a1.5 1.5 0 0 0-1.5-1.5H3.5A1.5 1.5 0 0 0 2 3v5.5A1.5 1.5 0 0 0 3.5 10H4" />
            </svg>
            {label}
          </span>
        )}
      </button>
      <span role="status" className="sr-only">
        {copied ? 'Copied' : failed ? 'Copy failed' : ''}
      </span>
    </>
  );
}
