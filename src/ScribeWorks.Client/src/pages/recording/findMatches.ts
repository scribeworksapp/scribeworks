export type Match = { segment: number; start: number; end: number };

// Every case-insensitive occurrence of query across the segment texts, in reading order.
export function findMatches(texts: string[], query: string): Match[] {
  const needle = query.trim().toLowerCase();
  if (needle === '') return [];
  const matches: Match[] = [];
  texts.forEach((text, segment) => {
    const haystack = text.toLowerCase();
    let from = haystack.indexOf(needle);
    while (from !== -1) {
      matches.push({ segment, start: from, end: from + needle.length });
      from = haystack.indexOf(needle, from + needle.length);
    }
  });
  return matches;
}
