import { findings } from '@shiplean/findings';
import type { FindingsStart } from '../api/findingsTypes';

// The one place that talks to @shiplean/findings, which counts features and sends the counts to ShipLean. What is tracked
// before startFindings waits in the library; after stopFindings nothing is counted. The names are listed in docs/findings.md.
// Never put a title, a name or anything else a person typed in a name or a tag.
type Tags = Record<string, string | undefined>;

let stopped = false;

export function startFindings({ app, person, collector }: FindingsStart): void {
  stopped = false;
  findings.start({ app, person, collector });
}

export function stopFindings(): void {
  stopped = true;
}

export function track(name: string, tags?: Tags): void {
  if (stopped) return;
  const set = Object.entries(tags ?? {}).filter((tag): tag is [string, string] => !!tag[1]);
  findings.track(name, undefined, set.length > 0 ? Object.fromEntries(set) : undefined);
}

// Counts an API call once it has succeeded, and hands on its answer.
export async function counted<T>(name: string, call: Promise<T>, tags?: Tags): Promise<T> {
  const answer = await call;
  track(name, tags);
  return answer;
}
