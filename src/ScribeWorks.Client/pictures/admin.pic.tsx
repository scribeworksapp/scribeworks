import { SIGN_UP } from './sample';
import {
  ADMIN_PEOPLE,
  AI_SETTINGS,
  USAGE,
  SIGN_IN_CHECK_FAILING,
  SIGN_IN_CHECK_PASSING,
  SIGN_IN_SETTINGS,
} from './sample/admin';
import { scene } from './scene';

scene({
  name: 'people-who-can-join',
  route: '/settings/people',
  api: { '/api/admin/people': ADMIN_PEOPLE, '/api/admin/sign-up': SIGN_UP },
  ready: 'Lena Fischer',
});

scene({
  name: 'people-invite',
  route: '/settings/people',
  api: { '/api/admin/people': ADMIN_PEOPLE, '/api/admin/sign-up': SIGN_UP },
  ready: 'Lena Fischer',
  act: async (page) => {
    await page.getByRole('button', { name: /Invite people/ }).click();
    const dialog = page.getByRole('dialog', { name: 'Invite people' });
    await dialog.getByLabel('Add another email').fill('new.person@example.com');
    await dialog.getByLabel('Add another email').press('Enter');
  },
});

scene({
  name: 'identity-proxy-passing',
  route: '/settings/sign-in',
  api: {
    '/api/admin/people': ADMIN_PEOPLE,
    '/api/admin/sign-in': SIGN_IN_SETTINGS,
    '/api/admin/sign-in/check': SIGN_IN_CHECK_PASSING,
  },
  height: 1000,
  ready: 'Your proxy sign-in',
});

scene({
  name: 'identity-proxy-failing',
  route: '/settings/sign-in',
  api: {
    '/api/admin/people': ADMIN_PEOPLE,
    '/api/admin/sign-in': SIGN_IN_SETTINGS,
    '/api/admin/sign-in/check': SIGN_IN_CHECK_FAILING,
  },
  height: 1000,
  ready: 'Token expired 3 min ago',
});

scene({
  name: 'ai-models-providers',
  route: '/settings/ai',
  api: { '/api/admin/people': ADMIN_PEOPLE, '/api/settings/ai': AI_SETTINGS },
  height: 600,
  ready: 'Office GPU',
});

scene({
  name: 'ai-models-tasks',
  route: '/settings/ai',
  api: { '/api/admin/people': ADMIN_PEOPLE, '/api/settings/ai': AI_SETTINGS },
  height: 424,
  ready: 'Office GPU',
  act: async (page) => {
    // Put the Models for each task card just under the top bar.
    await page
      .getByRole('heading', { name: 'Models for each task' })
      .evaluate((heading) => window.scrollBy(0, heading.getBoundingClientRect().top - 110));
  },
});

scene({
  name: 'ai-models-usage',
  route: '/settings/usage',
  api: { '/api/admin/people': ADMIN_PEOPLE, '/api/settings/usage': USAGE },
  height: 1140,
  ready: 'Tests and regenerates',
});
