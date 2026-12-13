import { SIGN_UP } from './sample';
import {
  ADMIN_PEOPLE,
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
