// A planted bad rule for replay.py: the app's join, then the two people who speak most trade numbers from the second
// window on. (Trading them in the whole recording only renames them, which the scorer rightly ignores.)
import { joinWindows as app, type JoinResult, type JoinWindowsOptions } from '../../../../src/ScribeWorks.Mobile/src/core/speakers/speakerJoin';
import type { WindowResult } from '../../../../src/ScribeWorks.Mobile/src/core/speakers/Diarizer';

export function joinWindows(windows: WindowResult[], options: JoinWindowsOptions): JoinResult {
  const joined = app(windows, options);
  const second = [...windows].sort((a, b) => a.index - b.index)[1];
  const speech = new Map<number, number>();
  for (const t of joined.turns) speech.set(t.speaker, (speech.get(t.speaker) ?? 0) + t.endMs - t.startMs);
  const [first, other] = [...speech].sort((a, b) => b[1] - a[1] || a[0] - b[0]).map(([who]) => who);
  if (!second || first === undefined || other === undefined) return joined;
  const swap = (who: number) => (who === first ? other : who === other ? first : who);
  return {
    turns: joined.turns.map((t) => (t.startMs >= second.startMs ? { ...t, speaker: swap(t.speaker) } : t)),
    count: joined.count,
    speakerOf: new Map(
      [...joined.speakerOf].map(([key, who]) => [key, Number(key.split(':')[0]) >= second.index ? swap(who) : who]),
    ),
  };
}
