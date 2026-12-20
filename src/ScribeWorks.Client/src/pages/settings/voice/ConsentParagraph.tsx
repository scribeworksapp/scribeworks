import { consentParts } from '@scribeworks/core';

// One paragraph of the signed words, its lead-in (or, when opening, its key terms) in bold.
export function ConsentParagraph({ text, opening }: { text: string; opening: boolean }) {
  return (
    <p>
      {consentParts(text, opening).map(({ text: part, bold }) =>
        bold ? <b key={part}>{part}</b> : part,
      )}
    </p>
  );
}
