import type { NewRecording, RecordingPatch, RecordingsRepo } from './RecordingsRepo';
import type { LocalRecording, Segment } from './types';

export interface MemoryRepoOptions {
  now?: () => string;
  newId?: () => string;
}

export function createMemoryRepo(options: MemoryRepoOptions = {}): RecordingsRepo {
  const now = options.now ?? (() => new Date().toISOString());
  let counter = 0;
  const newId = options.newId ?? (() => `rec-${++counter}`);
  const rows = new Map<string, LocalRecording>();
  const segmentsById = new Map<string, Segment[]>();
  const listeners = new Set<() => void>();
  const notify = () => listeners.forEach((l) => l());

  function must(id: string): LocalRecording {
    const row = rows.get(id);
    if (!row) throw new Error(`No recording ${id}`);
    return row;
  }

  function save(id: string, patch: RecordingPatch): LocalRecording {
    const next = { ...must(id), ...patch };
    rows.set(id, next);
    notify();
    return next;
  }

  return {
    async hasExternalId(sourceKind, externalId) {
      return [...rows.values()].some(
        (r) => r.sourceKind === sourceKind && r.externalId === externalId,
      );
    },
    async add(input: NewRecording) {
      const existing = [...rows.values()].find(
        (r) => r.sourceKind === input.sourceKind && r.externalId === input.externalId,
      );
      if (existing) return { recording: existing, created: false };
      const { stage, ...rest } = input;
      const recording: LocalRecording = {
        ...rest,
        id: newId(),
        stage: stage ?? 'queued',
        progress: 0,
        audioUploaded: false,
        sendToWebhooks: true,
        createdAt: now(),
      };
      rows.set(recording.id, recording);
      segmentsById.set(recording.id, []);
      notify();
      return { recording, created: true };
    },
    async list(filter) {
      return [...rows.values()]
        .filter((r) => !r.deletedAt && (!filter?.sourceKind || r.sourceKind === filter.sourceKind))
        .sort((a, b) => (a.recordedAt < b.recordedAt ? 1 : a.recordedAt > b.recordedAt ? -1 : 0));
    },
    async get(id) {
      return rows.get(id);
    },
    async segments(id) {
      return [...(segmentsById.get(id) ?? [])];
    },
    async appendSegments(id, segments) {
      must(id);
      segmentsById.set(id, [...(segmentsById.get(id) ?? []), ...segments]);
      notify();
    },
    async clearSegments(id) {
      must(id);
      segmentsById.set(id, []);
      notify();
    },
    async update(id, patch) {
      return save(id, patch);
    },
    async rename(id, title) {
      const trimmed = title.trim();
      if (trimmed.length < 1 || trimmed.length > 200)
        throw new Error('A title is 1 to 200 characters');
      return save(id, { title: trimmed });
    },
    async softDelete(id) {
      save(id, { deletedAt: now() });
    },
    subscribe(listener) {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },
  };
}
