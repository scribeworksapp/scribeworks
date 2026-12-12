import { useCallback, useMemo, useState, useSyncExternalStore } from 'react';
import { useServices } from '../../services/ServicesProvider';
import type { GroupSummary } from '../registry';
import { useReadOnFocus } from './useReadOnFocus';

type Counts = { agents: number; webhooks: number } | 'failed' | null;

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`;

// The Connections line: "2 agents · 1 webhook". Webhooks counts the person's own that are on plus the server's that also get
// their recordings (the two numbers the webhooks summary holds). Never needs action: a failed read says "Couldn't load".
export function connectionsText(counts: Counts): string {
  if (counts === null) return '';
  if (counts === 'failed') return "Couldn't load";
  if (counts.agents === 0 && counts.webhooks === 0) return 'No agents or webhooks';
  return `${plural(counts.agents, 'agent')} · ${plural(counts.webhooks, 'webhook')}`;
}

export function useConnectionsSummary(): GroupSummary {
  const { agents, webhooks, session } = useServices();
  const signedIn = useSyncExternalStore(session.subscribe, () => session.get() !== null);
  const [counts, setCounts] = useState<Counts>(null);

  const read = useCallback(() => {
    if (!signedIn) return () => undefined;
    let live = true;
    Promise.all([agents.get(), webhooks.summary()]).then(
      ([page, summary]) => {
        if (live)
          setCounts({
            agents: page.agents.length,
            webhooks: summary.mineOn + summary.serverCount,
          });
      },
      () => {
        if (live) setCounts('failed');
      },
    );
    return () => {
      live = false;
    };
  }, [agents, webhooks, signedIn]);
  useReadOnFocus(read);

  return useMemo(() => ({ text: connectionsText(counts), needsAction: false }), [counts]);
}
