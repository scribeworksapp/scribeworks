import { SIGN_UP } from './sample';
import { ADMIN_PEOPLE } from './sample/admin';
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
