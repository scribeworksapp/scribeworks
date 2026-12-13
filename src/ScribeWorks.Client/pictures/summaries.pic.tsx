import { PEOPLE, WEEKLY_PLANNING_ID } from './sample';
import { recordingApi } from './sample';
import { WEEKLY_PLANNING_CLEANED } from './sample/cleanup';
import { TEMPLATES } from './sample/summaries';
import { scene } from './scene';

scene({
  name: 'summaries-card',
  route: `/recordings/${WEEKLY_PLANNING_ID}`,
  api: recordingApi(WEEKLY_PLANNING_CLEANED),
  ready: 'The team will cut the 1.4 release candidate on Tuesday at noon.',
  height: 720,
  act: async (page) => {
    await page.getByRole('region', { name: 'Summary' }).evaluate((el) => {
      window.scrollTo(0, el.getBoundingClientRect().top + window.scrollY - 70);
    });
  },
});

scene({
  name: 'summaries-template',
  route: '/settings/summary-templates',
  api: { '/api/summary-templates': TEMPLATES, '/api/admin/people': PEOPLE },
  ready: 'Voice note',
  height: 760,
});
