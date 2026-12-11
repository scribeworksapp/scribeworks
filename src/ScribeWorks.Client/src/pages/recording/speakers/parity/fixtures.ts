import { readFileSync } from 'node:fs';
import type { RecordingPage } from '../../../../api/recordingsTypes';
import { goldenFile, type GoldenName } from '../goldens';

function readGolden(name: GoldenName): RecordingPage {
  return JSON.parse(
    readFileSync(
      new URL(`../../../../../../contracts/${goldenFile(name)}`, import.meta.url),
      'utf8',
    ),
  ) as RecordingPage;
}

function copyMatchFields(phone: RecordingPage, matched: RecordingPage): RecordingPage {
  const view = structuredClone(phone);
  for (const row of view.speakers.rows) {
    const source = matched.speakers.rows.find((r) => r.id === row.id);
    if (source) row.match = source.match;
  }
  return view;
}

/** SCR-1027 W7 on phone: Found on phone tag, matches from the matched server golden. */
export function w7PhoneMatched(): RecordingPage {
  return copyMatchFields(readGolden('speakers-phone'), readGolden('speakers-matched'));
}

/** W7b: one Matched speaker; ⋯ is only there for Not me. */
export function w7bLoneMatched(): RecordingPage {
  const view = structuredClone(readGolden('one-speaker'));
  view.speakers.source = 'phone';
  view.speakers.sourceTag = 'Found on phone';
  view.speakers.footerLabel = 'Found on Pixel 9 · People: Auto';
  view.speakers.rows[0].match = 'matched';
  return view;
}

/** W7c: shared viewer; the server strips every match field. */
export function w7cSharedViewer(): RecordingPage {
  const view = w7PhoneMatched();
  view.access = 'viewer';
  view.speakers.rows = view.speakers.rows.map((row) => ({ ...row, match: null }));
  return view;
}

/** W7d: Joel chose Not me — unnamed with no match; Speaker 2 still suggests. */
export function w7dNotMeCleared(): RecordingPage {
  const view = w7PhoneMatched();
  const joel = view.speakers.rows.find((r) => r.isYou)!;
  joel.name = null;
  joel.label = 'Speaker 1';
  joel.initials = '1';
  joel.match = null;
  return view;
}

/** W7e: a hand rename cleared the match on Speaker 1. */
export function w7eHandRename(): RecordingPage {
  const view = w7PhoneMatched();
  const joel = view.speakers.rows.find((r) => r.isYou)!;
  joel.name = 'Sam Lee';
  joel.label = 'Sam Lee';
  joel.initials = 'SL';
  joel.isYou = false;
  joel.match = null;
  return view;
}

/** W10a: phone owner hint before audio arrives — suggest only, never Matched. */
export function w10HintNoAudio(): RecordingPage {
  const view = structuredClone(readGolden('speakers-phone'));
  view.audioUrl = null;
  view.speakers.rows = view.speakers.rows.slice(0, 2).map((row, index) => ({
    ...row,
    name: null,
    label: `Speaker ${index + 1}`,
    initials: String(index + 1),
    isYou: false,
    match: index === 0 ? 'suggested' : null,
  }));
  view.speakers.footerLabel = 'Found on Pixel 9 · People: Auto';
  return view;
}
