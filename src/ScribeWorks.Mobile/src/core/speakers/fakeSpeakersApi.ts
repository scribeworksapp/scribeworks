import { ApiFailure } from '../upload/RecordingsApi';
import type {
  RecordingSpeakers,
  SpeakerNameSuggestion,
  SpeakerRow,
  SpeakerSegment,
  SpeakersApi,
} from './SpeakersApi';

export type FakeSpeakersMethod = 'get' | 'name' | 'names';

export interface FakeSpeakersApi extends SpeakersApi {
  // Every call that reached the fake, in order.
  calls: { method: FakeSpeakersMethod; args: unknown[] }[];
  // Makes the next calls of a method reject with the failure; null stops it.
  failWith(method: FakeSpeakersMethod, failure: ApiFailure | null): void;
}

const talk = ['3:18', '2:05', '1:40', '0:42'];
const lineCounts = [6, 4, 3, 1];

function initialsOf(name: string): string {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0].toUpperCase())
    .join('');
}

// Four speakers, the third one unnamed; the golden shape of a done recording.
function initialRows(): SpeakerRow[] {
  const names: (string | null)[] = ['Mara Okafor', 'Lena Fischer', null, 'Sam Ortiz'];
  return names.map((name, i) => ({
    id: `speaker-${i + 1}`,
    number: i + 1,
    name,
    label: name ?? `Speaker ${i + 1}`,
    initials: name ? initialsOf(name) : String(i + 1),
    tint: i + 1,
    isYou: i === 0,
    talkLabel: talk[i],
    sharePct: [43, 27, 22, 8][i],
    lines: lineCounts[i],
    isShort: false,
    samples: [
      { startMs: i * 60_000, endMs: i * 60_000 + 7_000, text: `Sample from speaker ${i + 1}.` },
    ],
  }));
}

function initialSegments(): SpeakerSegment[] {
  const order = [1, 2, 1, 3, 4, 2, 1, 3];
  return order.map((n, index) => ({
    index,
    startMs: index * 10_000,
    endMs: index * 10_000 + 9_000,
    timeLabel: `00:00:${String(index * 10).padStart(2, '0')}`,
    text: `Line ${index + 1}.`,
    speakerId: `speaker-${n}`,
  }));
}

export function createFakeSpeakersApi(): FakeSpeakersApi {
  const rows = initialRows();
  const segments = initialSegments();
  const failures = new Map<FakeSpeakersMethod, ApiFailure>();
  const known = ['Lena Fischer', 'Mara Okafor', 'Sam Ortiz'];

  const view = (): RecordingSpeakers => ({
    speakers: {
      state: 'done',
      progressPct: null,
      statusLabel: null,
      errorLabel: null,
      foundLabel: '3 Dec 2026, 10:45 · on server',
      engineLabel: 'fake-engine',
      fixesLabel: null,
      shortLabel: null,
      rows: rows.map((r) => ({ ...r })),
      timeline: segments.map((s) => ({
        speakerId: s.speakerId ?? '',
        startMs: s.startMs,
        endMs: s.endMs,
      })),
    },
    segments: segments.map((s) => ({ ...s })),
    audioUrl: 'https://scribeworks.example/api/recordings/server-1/audio',
  });

  const fake: FakeSpeakersApi = {
    calls: [],
    failWith(method, failure) {
      if (failure) failures.set(method, failure);
      else failures.delete(method);
    },
    get: async (serverId) => {
      fake.calls.push({ method: 'get', args: [serverId] });
      const failure = failures.get('get');
      if (failure) throw failure;
      return view();
    },
    name: async (serverId, speakerId, name) => {
      fake.calls.push({ method: 'name', args: [serverId, speakerId, name] });
      const failure = failures.get('name');
      if (failure) throw failure;
      const row = rows.find((r) => r.id === speakerId);
      if (!row) throw new ApiFailure('client', 404, 'not_found');
      row.name = name;
      row.label = name ?? `Speaker ${row.number}`;
      row.initials = name ? initialsOf(name) : String(row.number);
      return view();
    },
    names: async (prefix) => {
      fake.calls.push({ method: 'names', args: [prefix] });
      const failure = failures.get('names');
      if (failure) throw failure;
      const lower = prefix.toLowerCase();
      return known
        .filter((n) => n.toLowerCase().startsWith(lower))
        .map((name): SpeakerNameSuggestion => ({ name, usedLabel: '2 recordings' }));
    },
  };
  return fake;
}
