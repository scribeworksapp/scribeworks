import type { AiWhere } from '../../../../api/aiTypes';

const PILL = 'inline-block rounded-full px-2.5 py-0.5 text-xs font-bold whitespace-nowrap';

// Local or Cloud, in words, so colour is never the only cue.
export function WherePill({ where }: { where: AiWhere }) {
  return where === 'local' ? (
    <span className={`${PILL} bg-ok-soft text-ok`}>Local</span>
  ) : (
    <span className={`${PILL} bg-wait-soft text-wait`}>Cloud</span>
  );
}
