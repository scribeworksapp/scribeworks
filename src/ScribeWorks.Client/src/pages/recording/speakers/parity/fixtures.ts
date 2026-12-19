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

// The words SpeakerStateLabels.FooterOf sends for speakers found on a phone.
const phoneFooter = 'Found on Pixel 9 with People: Auto. Identify again runs on your server.';

/** SCR-1027 W7 on phone: the matched server golden, with its speakers found on the phone. */
export function w7PhoneMatched(): RecordingPage {
  const view = readGolden('speakers-matched');
  const phone = readGolden('speakers-phone').speakers;
  view.speakers = {
    ...view.speakers,
    source: phone.source,
    sourceTag: phone.sourceTag,
    foundLabel: phone.foundLabel,
    engineLabel: phone.engineLabel,
    peopleLabel: phone.peopleLabel,
    peopleCount: phone.peopleCount,
    footerLabel: phoneFooter,
  };
  return view;
}

/** W7b: one Matched speaker; ⋯ is only there for Not me. */
export function w7bLoneMatched(): RecordingPage {
  const view = structuredClone(readGolden('one-speaker'));
  view.speakers.source = 'phone';
  view.speakers.sourceTag = 'Found on phone';
  view.speakers.footerLabel = phoneFooter;
  view.speakers.rows[0].match = 'matched';
  return view;
}

/** W7c: Mara's view of a recording shared with her: no match state, and You is on her own row. */
export function w7cSharedViewer(): RecordingPage {
  const view = w7PhoneMatched();
  view.access = 'viewer';
  view.speakers.rows = view.speakers.rows.map((row) => ({
    ...row,
    match: null,
    isYou: row.name === 'Mara Okafor',
  }));
  return view;
}

/** W7d: Joel chose Not me — unnamed with no match; Speaker 2 still suggests. */
export function w7dNotMeCleared(): RecordingPage {
  const view = w7PhoneMatched();
  const joel = view.speakers.rows.find((r) => r.isYou)!;
  joel.name = null;
  joel.label = 'Speaker 1';
  joel.initials = '1';
  joel.isYou = false;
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

/** W10: the phone's owner hint with no audio on the server: it asks, and is never Matched. */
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
  view.speakers.footerLabel = phoneFooter;
  return view;
}
