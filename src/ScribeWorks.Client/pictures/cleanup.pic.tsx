import { PEOPLE, recordingApi, WEEKLY_PLANNING_ID } from './sample';
import { CHANGES, VOCABULARY_MINE, WEEKLY_PLANNING_CLEANED } from './sample/cleanup';
import { scene } from './scene';

const api = {
  ...recordingApi(WEEKLY_PLANNING_CLEANED),
  [`/api/recordings/${WEEKLY_PLANNING_ID}/cleanup/changes`]: CHANGES,
};
const route = `/recordings/${WEEKLY_PLANNING_ID}`;
const ready = 'The team will cut the 1.4 release candidate on Tuesday at noon.';

scene({
  name: 'cleanup-clean-view',
  route,
  api,
  ready,
  height: 800,
  act: async (page) => {
    await page.getByRole('button', { name: 'Clean', exact: true }).evaluate((el) => {
      window.scrollTo(0, el.getBoundingClientRect().top + window.scrollY - 100);
    });
  },
});

scene({
  name: 'cleanup-changes',
  route,
  api,
  ready,
  height: 800,
  act: async (page) => {
    await page.getByRole('button', { name: 'Changes', exact: true }).click();
    await page.getByRole('list', { name: 'Legend' }).waitFor();
    await page.getByRole('button', { name: 'Changes', exact: true }).evaluate((el) => {
      window.scrollTo(0, el.getBoundingClientRect().top + window.scrollY - 100);
    });
  },
});

scene({
  name: 'cleanup-vocabulary',
  route: '/settings/vocabulary',
  api: { '/api/vocabulary': VOCABULARY_MINE, '/api/admin/people': PEOPLE },
  ready: 'Priya Nair',
  height: 600,
});
