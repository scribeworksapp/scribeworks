import type { RecordingsApi } from '../upload/RecordingsApi';
import { isAutomaticTitle } from './defaultTitle';
import type { RecordingsRepo } from './RecordingsRepo';

// Brings the server's names to the phone's rows: the server names a recording after its summary, and a person can rename it
// on the web (SCR-1604). A row takes the server's title while it still has its automatic name or the server's last one. A
// row renamed on the phone keeps its name.
export async function takeServerTitles(
  repo: RecordingsRepo,
  api: Pick<RecordingsApi, 'listMine'>,
): Promise<void> {
  const titles = new Map((await api.listMine()).map((r) => [r.id, r.title]));
  for (const row of await repo.list()) {
    const title = row.serverId === undefined ? undefined : titles.get(row.serverId);
    if (title === undefined || title === row.serverTitle) continue;
    const follows = isAutomaticTitle(row.title) || row.title === row.serverTitle;
    await repo.update(row.id, { serverTitle: title, ...(follows ? { title } : {}) });
  }
}
