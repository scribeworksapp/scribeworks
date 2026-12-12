// The small tag after a line that isn't in the recording's main language. It sits outside the line's text, and
// select-none keeps it out of a selection, a copy and the search; the accessible name is the language's name.
function languageName(code: string): string {
  try {
    return new Intl.DisplayNames(['en'], { type: 'language' }).of(code.toLowerCase()) ?? code;
  } catch {
    return code;
  }
}

export function LanguageTag({ code }: { code: string }) {
  return (
    <span
      role="img"
      aria-label={languageName(code)}
      data-testid="language-tag"
      className="ml-2 inline-block rounded-sm bg-ok-soft px-1.5 align-middle font-mono text-[0.6875rem] leading-5 font-bold text-ok select-none"
    >
      {code}
    </span>
  );
}

// A paragraph made of several raw lines gets a tag only when all of them carry the same one.
export function sharedTag(tags: (string | null)[]): string | null {
  const first = tags[0];
  return first && tags.every((t) => t === first) ? first : null;
}
