import { useState } from 'react';
import { summaryTestIds } from './testIds';
import type { CardProps } from './types';

// Copies the card's copyText (Markdown) to the clipboard. "Copied" holds until the text changes.
export function CopyButton({ card }: CardProps) {
  const [copied, setCopied] = useState<string | null>(null);
  const text = card.copyText;
  if (text === null) return <span data-testid={summaryTestIds.copyButton} />;

  async function copy(value: string) {
    try {
      await navigator.clipboard.writeText(value);
      setCopied(value);
    } catch {
      setCopied(null);
    }
  }

  return (
    <button
      type="button"
      className="btn-ghost"
      data-testid={summaryTestIds.copyButton}
      onClick={() => void copy(text)}
    >
      {copied === text ? 'Copied as Markdown' : 'Copy'}
    </button>
  );
}
