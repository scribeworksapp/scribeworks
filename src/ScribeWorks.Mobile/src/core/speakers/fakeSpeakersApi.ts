import { ApiFailure } from '../upload/RecordingsApi';
import type {
  RecordingSpeakers,
  SpeakerNameSuggestion,
  SpeakerRow,
  SpeakerSegment,
  SpeakersApi,
} from './SpeakersApi';

export type FakeSpeakersMethod = 'get' | 'name' | 'names' | 'identify';

export interface FakeSpeakersApi extends SpeakersApi {
  // Every call that reached the fake, in order.
  calls: { method: FakeSpeakersMethod; args: unknown[] }[];
  // Makes the next calls of a method reject with the failure; null stops it.
  failWith(method: FakeSpeakersMethod, failure: ApiFailure | null): void;
  // Makes the next call of a method reject with the failure once, then it works again.
  failOnce(method: FakeSpeakersMethod, failure: ApiFailure): void;
}

const lineMs = 14_000;
// Which speaker says each of the eight lines; every speaker has two, so the rows below agree with the segments.
const order = [1, 2, 1, 3, 4, 2, 3, 4];

function clock(ms: number): string {
  const total = Math.floor(ms / 1000);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${pad(Math.floor(total / 3600))}:${pad(Math.floor(total / 60) % 60)}:${pad(total % 60)}`;
}

function initialsOf(name: string): string {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0].toUpperCase())
    .join('');
}

function initialSegments(): SpeakerSegment[] {
  return order.map((n, index) => ({
    index,
    startMs: index * lineMs,
    endMs: (index + 1) * lineMs,
    timeLabel: clock(index * lineMs),
    text: `Line ${index + 1}.`,
    speakerId: `speaker-${n}`,
    languageTag: null,
  }));
}

// Four speakers, the third one unnamed; the golden shape of a done recording. Talk, share, lines and samples are
// worked out from the segments.
function initialRows(segments: SpeakerSegment[]): SpeakerRow[] {
  const names: (string | null)[] = ['Mara Okafor', 'Lena Fischer', null, 'Sam Ortiz'];
  const totalMs = segments.reduce((sum, s) => sum + s.endMs - s.startMs, 0);
  return names.map((name, i) => {
    const id = `speaker-${i + 1}`;
    const mine = segments.filter((s) => s.speakerId === id);
    const talkMs = mine.reduce((sum, s) => sum + s.endMs - s.startMs, 0);
    const seconds = Math.round(talkMs / 1000);
    return {
      id,
      number: i + 1,
      name,
      label: name ?? `Speaker ${i + 1}`,
      initials: name ? initialsOf(name) : String(i + 1),
      tint: i + 1,
      isYou: i === 0,
      talkLabel: `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`,
      sharePct: Math.round((talkMs / totalMs) * 100),
      lines: mine.length,
      isShort: talkMs < 20_000,
      samples: mine.slice(0, 1).map((s) => ({ startMs: s.startMs, endMs: s.endMs, text: s.text })),
      match: null,
      matchTip: null,
      unmatch: null,
      unmatchLabel: null,
    };
  });
}

export function createFakeSpeakersApi(): FakeSpeakersApi {
  const segments = initialSegments();
  const rows = initialRows(segments);
  const failures = new Map<FakeSpeakersMethod, ApiFailure>();
  const failuresOnce = new Map<FakeSpeakersMethod, ApiFailure>();
  const takeOnce = (method: FakeSpeakersMethod) => {
    const once = failuresOnce.get(method);
    failuresOnce.delete(method);
    return once;
  };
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
      source: null,
      sourceTag: null,
      footerLabel: null,
      peopleLabel: null,
      peopleCount: null,
      matchNote: null,
      rows: rows.map((r) => ({ ...r })),
      timeline: segments.map((s) => ({
        speakerId: s.speakerId ?? '',
        startMs: s.startMs,
        endMs: s.endMs,
        startLabel: clock(s.startMs),
      })),
    },
    segments: segments.map((s) => ({ ...s })),
    audioUrl: 'https://scribeworks.example/api/app/recordings/server-1/audio',
  });

  const fake: FakeSpeakersApi = {
    calls: [],
    failWith(method, failure) {
      if (failure) failures.set(method, failure);
      else failures.delete(method);
    },
    failOnce(method, failure) {
      failuresOnce.set(method, failure);
    },
    identify: async (serverId, options) => {
      fake.calls.push({ method: 'identify', args: [serverId, options] });
      const failure = takeOnce('identify') ?? failures.get('identify');
      if (failure) throw failure;
      return view();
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
