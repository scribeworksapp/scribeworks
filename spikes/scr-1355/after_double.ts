// A stand-in for the app's afterDecode.ts with K1's exact signature, only for the `after` verb's own check: it drops a
// line whose text starts with "#" and joins two lines when the first ends with ",". It keeps the first's start, speaker
// and language and the last's end.
interface Segment { startMs: number; endMs: number; text: string; speaker?: number | null; language?: string }
interface DecodedLine { segment: Segment; levelDb: number | null }
interface AfterDecode { push(line: DecodedLine): void; flush(): void }

export function createAfterDecode(onSegment: (segment: Segment) => void): AfterDecode {
  let held: Segment | null = null;
  const release = () => { if (held) onSegment(held); held = null; };
  return {
    push: ({ segment }) => {
      if (segment.text.startsWith('#')) return;
      if (held) {
        held = { ...held, endMs: segment.endMs, text: `${held.text} ${segment.text}` };
      } else held = { ...segment };
      if (!held.text.endsWith(',')) release();
    },
    flush: release,
  };
}
