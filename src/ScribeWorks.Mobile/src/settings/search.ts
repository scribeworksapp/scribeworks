import { settingsGroups, settingsSections } from './registry';
import type { SearchEntry, SettingsGroupId, SettingsSectionId } from './types';

// Search over the rows the visible sections register (K1).

export type IndexedEntry = SearchEntry & {
  group: SettingsGroupId;
  section: SettingsSectionId;
  // Where the row lives, as the results show it: "Processing & upload › When it runs", or just "Recording".
  path: string;
};

// The entries of the visible sections, in registry order, each with the path it lives at. The section's header joins
// the path only when the section has one and its group holds more than one section.
export function allSearchEntries(visible: ReadonlySet<SettingsSectionId>): IndexedEntry[] {
  return settingsGroups.flatMap((group) =>
    group.sections
      .filter((id) => visible.has(id))
      .flatMap((id) => {
        const { header, search } = settingsSections[id];
        const path =
          header && group.sections.length > 1 ? `${group.title} › ${header}` : group.title;
        return search.map((entry) => ({ ...entry, group: group.id, section: id, path }));
      }),
  );
}

// Lower case, with accents and other combining marks removed.
function fold(text: string): string {
  return text.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
}

// Entries whose title, description or keywords hold every word of the query, title matches first. Case and accents
// are ignored. Registry order is kept inside each of the two tiers.
export function searchSettings(query: string, entries: readonly IndexedEntry[]): IndexedEntry[] {
  const words = fold(query).split(/\s+/).filter(Boolean);
  if (words.length === 0) return [];
  const titleMatches: IndexedEntry[] = [];
  const otherMatches: IndexedEntry[] = [];
  for (const entry of entries) {
    const title = fold(entry.title);
    const rest = fold([entry.description ?? '', ...(entry.keywords ?? [])].join(' '));
    if (words.every((w) => title.includes(w))) titleMatches.push(entry);
    else if (words.every((w) => title.includes(w) || rest.includes(w))) otherMatches.push(entry);
  }
  return [...titleMatches, ...otherMatches];
}
