import { StyleSheet, Text, type TextStyle } from 'react-native';
import { useTheme } from '../../theme';

// Lower case, with accents removed, one character at a time so offsets stay aligned with the original text.
function foldChar(char: string): string {
  return char.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
}

// The [start, end) ranges of `text` that hold a word of `query`, ignoring case and accents, merged where they touch.
export function matchRanges(text: string, query: string): [number, number][] {
  const words = query
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .split(/\s+/)
    .filter(Boolean);
  if (words.length === 0) return [];
  let folded = '';
  const origin: number[] = [];
  let index = 0;
  for (const char of text) {
    const piece = foldChar(char);
    for (let i = 0; i < piece.length; i++) origin.push(index);
    folded += piece;
    index += char.length;
  }
  const ranges: [number, number][] = [];
  for (const word of words) {
    for (let at = folded.indexOf(word); at !== -1; at = folded.indexOf(word, at + 1)) {
      const last = at + word.length - 1;
      const lastChar = text.codePointAt(origin[last]);
      ranges.push([
        origin[at],
        origin[last] + (lastChar !== undefined && lastChar > 0xffff ? 2 : 1),
      ]);
    }
  }
  ranges.sort((a, b) => a[0] - b[0]);
  const merged: [number, number][] = [];
  for (const range of ranges) {
    const prev = merged[merged.length - 1];
    if (prev && range[0] <= prev[1]) prev[1] = Math.max(prev[1], range[1]);
    else merged.push([range[0], range[1]]);
  }
  return merged;
}

// The text with every match of the query drawn on a tinted background, as the mock-up's `.hit` does.
export function HighlightedText({
  text,
  query,
  style,
  testID,
}: {
  text: string;
  query: string;
  style?: TextStyle | TextStyle[];
  testID?: string;
}) {
  const { colors } = useTheme();
  const parts: { text: string; hit: boolean }[] = [];
  let cursor = 0;
  for (const [start, end] of matchRanges(text, query)) {
    if (start > cursor) parts.push({ text: text.slice(cursor, start), hit: false });
    parts.push({ text: text.slice(start, end), hit: true });
    cursor = end;
  }
  if (cursor < text.length) parts.push({ text: text.slice(cursor), hit: false });
  return (
    <Text testID={testID} numberOfLines={2} style={[style, { color: colors.ink }]}>
      {parts.map((part, i) =>
        part.hit ? (
          <Text
            key={i}
            testID="highlight"
            style={[styles.hit, { backgroundColor: colors.waitSoft, color: colors.ink }]}
          >
            {part.text}
          </Text>
        ) : (
          part.text
        ),
      )}
    </Text>
  );
}

const styles = StyleSheet.create({
  hit: { borderRadius: 3 },
});
