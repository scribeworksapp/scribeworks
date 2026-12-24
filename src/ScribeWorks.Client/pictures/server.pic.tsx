// Pictures for server transcription, tags and web corrections: the landing page's `landing-` versions and the docs' own.
import type { RecordingPage } from '../src/api/recordingsTypes';
import {
  recordingApi,
  TAGS_PAGE,
  TAG_ROWS,
  TRANSCRIPTION_ADMIN,
  WEEKLY_PLANNING,
  WEEKLY_PLANNING_ID,
} from './sample';
import { ADMIN_PEOPLE } from './sample/admin';
import { scene } from './scene';

// What every Settings page asks for: the people count in the sidebar and whether Improve transcription shows.
const SETTINGS_PAGE = {
  '/api/admin/people': ADMIN_PEOPLE,
  '/api/settings/improve-transcription': {
    shown: true,
    joined: true,
    sinceLabel: '3 Dec',
    canJoin: true,
    needsAudioLabel: null,
  },
};

const READY = 'The team will cut the 1.4 release candidate on Tuesday at noon.';
const RECORDING = `/recordings/${WEEKLY_PLANNING_ID}`;

// Settings > Transcription: the switch, the four server models with the memory each needs, and one greyed out.
for (const name of ['landing-server-transcription', 'server-transcription-models']) {
  scene({
    name,
    route: '/settings/transcription',
    api: { ...SETTINGS_PAGE, '/api/admin/transcription': TRANSCRIPTION_ADMIN },
    height: 900,
    ready: 'Whisper large-v3 · int8',
  });
}

// A recording whose summary has tags: the model chose Planning and Hiring when it wrote the summary.
const TAGGED: RecordingPage = {
  ...WEEKLY_PLANNING,
  summary: {
    ...WEEKLY_PLANNING.summary,
    tags: [TAG_ROWS[2], TAG_ROWS[0]].map(({ id, name, colour }) => ({ id, name, colour })),
  },
};
for (const name of ['landing-summary-tags', 'tags-on-recording']) {
  scene({
    name,
    route: RECORDING,
    api: { ...recordingApi(TAGGED), '/api/tags': TAGS_PAGE },
    height: 900,
    ready: READY,
  });
}

// Settings > Tags.
scene({
  name: 'tags-list',
  route: '/settings/tags',
  api: { ...SETTINGS_PAGE, '/api/tags': TAGS_PAGE },
  height: 800,
  ready: 'Weekly planning, roadmap and release decisions.',
});

// The correction box open on a line of the raw transcript, for a person who joined Help improve transcription.
scene({
  name: 'corrections-box',
  route: RECORDING,
  api: { ...recordingApi({ ...WEEKLY_PLANNING, canCorrect: true }), '/api/tags': TAGS_PAGE },
  height: 800,
  ready: READY,
  act: async (page) => {
    await page.getByRole('button', { name: 'Raw', exact: true }).click();
    const line = page.getByRole('group', { name: 'Transcript version' });
    await line.evaluate((g) => window.scrollBy(0, g.getBoundingClientRect().top - 110));
    const target = page.getByText('Then we cut the release candidate Tuesday at noon').first();
    await target.hover();
    const group = target.locator('xpath=ancestor-or-self::*[contains(@class,"group")][1]');
    await group.getByRole('button', { name: 'Correct this line' }).click();
    const box = page.locator('textarea[aria-label="Correct this line"]');
    await box.waitFor();
    await box.evaluate((e) => e.scrollIntoView({ block: 'center' }));
    await page.mouse.move(640, 5);
  },
});
