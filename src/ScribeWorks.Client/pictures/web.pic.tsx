import {
  recordingApi,
  BANGKOK,
  BANGKOK_ID,
  ME_SIGNED_OUT,
  RECORDINGS,
  RECORDINGS_EMPTY,
  WEEKLY_PLANNING,
  WEEKLY_PLANNING_ID,
} from './sample';
import { scene } from './scene';

scene({
  name: 'web-recordings',
  route: '/',
  api: { '/api/recordings': RECORDINGS },
  ready: 'Candidate interview, backend',
  height: 400,
});

scene({
  name: 'web-recording',
  route: `/recordings/${WEEKLY_PLANNING_ID}`,
  api: recordingApi(WEEKLY_PLANNING),
  height: 1000,
  ready: 'The team will cut the 1.4 release candidate on Tuesday at noon.',
});

scene({
  name: 'web-sign-in',
  route: '/sign-in',
  me: ME_SIGNED_OUT,
  api: {},
  ready: 'Continue with Google',
  height: 440,
});

scene({
  name: 'web-empty',
  route: '/',
  api: { '/api/recordings': RECORDINGS_EMPTY },
  ready: 'No recordings yet',
  height: 360,
});

scene({
  name: 'web-languages',
  route: `/recordings/${BANGKOK_ID}`,
  api: recordingApi(BANGKOK),
  ready: 'Supplier call, Bangkok',
  act: async (page) => {
    await page.getByRole('button', { name: 'English, Thai', exact: true }).hover();
    await page.getByText('The summary is in English.').waitFor();
  },
});
