export interface ListedLanguage {
  code: string;
  on: boolean;
}
export type LanguageList = readonly ListedLanguage[];

export const onCodes = (list: LanguageList): string[] =>
  list.filter((item) => item.on).map((item) => item.code);

export const defaultLanguage = (list: LanguageList): string | null =>
  list.find((item) => item.on)?.code ?? null;

// Adds a language at the end, off. A code already listed returns the same list.
export const addLanguage = (list: LanguageList, code: string): LanguageList =>
  list.some((item) => item.code === code) ? list : [...list, { code, on: false }];

// A code that isn't listed returns the same list.
export const removeLanguage = (list: LanguageList, code: string): LanguageList =>
  list.some((item) => item.code === code) ? list.filter((item) => item.code !== code) : list;

// Moves the item at index `from` to index `to`. An index out of range, or no move, returns the same list.
export const moveLanguage = (list: LanguageList, from: number, to: number): LanguageList => {
  const inRange = (index: number) => Number.isInteger(index) && index >= 0 && index < list.length;
  if (!inRange(from) || !inRange(to) || from === to) return list;
  const next = [...list];
  const [item] = next.splice(from, 1);
  next.splice(to, 0, item);
  return next;
};

// A code that isn't listed, or is already in that state, returns the same list.
export const setLanguageOn = (list: LanguageList, code: string, on: boolean): LanguageList => {
  const item = list.find((entry) => entry.code === code);
  if (!item || item.on === on) return list;
  return list.map((entry) => (entry.code === code ? { ...entry, on } : entry));
};
