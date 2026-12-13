import { SIGN_UP } from './sample';
import {
  ADMIN_PEOPLE,
  ADMIN_STORAGE,
  AI_SETTINGS,
  DELIVERIES,
  WEBHOOK_EDIT,
  WEBHOOK_ID,
  WEBHOOK_NEW,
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
  height: 840,
  ready: 'Tests and regenerates',
  // Starts below the month bars: the app draws none for the month you are on (a bug).
  act: async (page) => {
    await page
      .getByText("Cost on the server's keys", { exact: true })
      .evaluate((el) => window.scrollBy(0, el.getBoundingClientRect().top - 110));
  },
});

scene({
  name: 'webhooks-add',
  route: '/settings/webhooks/new',
  api: { '/api/webhooks/new': WEBHOOK_NEW },
  height: 1140,
  ready: 'Add webhook',
  act: async (page) => {
    await page.getByLabel('Name', { exact: true }).fill('Meeting notes');
    await page
      .getByLabel('Endpoint URL', { exact: true })
      .fill('https://hooks.example.com/scribeworks');
    await page.getByRole('checkbox', { name: /transcript\.ready/ }).check();
    await page.getByRole('checkbox', { name: /summary\.ready/ }).check();
  },
});

scene({
  name: 'webhooks-deliveries',
  route: `/settings/webhooks/${WEBHOOK_ID}/deliveries`,
  api: {
    [`/api/webhooks/${WEBHOOK_ID}`]: WEBHOOK_EDIT,
    [`/api/webhooks/${WEBHOOK_ID}/deliveries`]: DELIVERIES,
  },
  height: 740,
  ready: 'The last 3 tries got 502 Bad Gateway',
});

scene({
  name: 'storage-settings',
  route: '/settings/storage',
  api: { '/api/admin/people': ADMIN_PEOPLE, '/api/storage': ADMIN_STORAGE },
  height: 335,
  ready: 'Audio is kept until its recording is deleted',
});
