import { levelBars } from './levelBars';
import { PART_MS } from './readSteps';

// The part as a waveform: what was heard so far in green, the time left in grey.
export function LevelMeter({ levels, sampleMs }: { levels: number[]; sampleMs: number }) {
  return (
    <span aria-hidden="true" data-testid="mic-level" className="flex h-7.5 items-center gap-[3px]">
      {levelBars(levels, PART_MS / sampleMs).map((pct, bar) => (
        <i
          key={bar}
          className={`block w-1 rounded-sm ${pct === null ? 'bg-edge-strong' : 'bg-ok'}`}
          style={{ height: `${4 + Math.round((pct ?? 0) * 0.24)}px` }}
        />
      ))}
    </span>
  );
}
