// The Tags API (SCR-1605 C2, C3).
export type TagView = { id: string; name: string; colour: string };
export type TagRow = TagView & { description: string; recordings: number };
export type TagsPage = { rows: TagRow[]; countLabel: string; fullLabel: string | null };
export type TagInput = { name: string; description: string; colour: string };
