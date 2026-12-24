import { recordingApi, WEEKLY_PLANNING, WEEKLY_PLANNING_ID } from './sample';
import { SHARED_WITH_ME, WEEKLY_PLANNING_AS_VIEWER, WEEKLY_SHARING } from './sample/sharing';
import { scene } from './scene';

scene({
  name: 'sharing-dialog',
  route: `/recordings/${WEEKLY_PLANNING_ID}`,
  api: {
    ...recordingApi(WEEKLY_PLANNING),
    [`/api/recordings/${WEEKLY_PLANNING_ID}/sharing`]: WEEKLY_SHARING,
  },
  ready: 'The team will cut the 1.4 release candidate on Tuesday at noon.',
  act: async (page) => {
    await page.getByRole('button', { name: 'Share', exact: true }).click();
    await page.getByRole('dialog').getByText('Sam Lee').waitFor();
  },
});

scene({
  name: 'sharing-viewer',
  route: `/recordings/${WEEKLY_PLANNING_ID}`,
  api: recordingApi(WEEKLY_PLANNING_AS_VIEWER),
  height: 540,
  ready: 'The team will cut the 1.4 release candidate on Tuesday at noon.',
});

scene({
  name: 'sharing-with-me',
  route: '/?owner=others',
  api: { '/api/recordings': SHARED_WITH_ME },
  height: 400,
  ready: 'Weekly planning',
});
