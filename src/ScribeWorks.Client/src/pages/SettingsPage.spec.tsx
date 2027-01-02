import { readFileSync } from 'node:fs';
import { expect, test } from '@playwright/experimental-ct-react';
import type { Page } from 'playwright';
import { SettingsPage } from './SettingsPage';
import { SettingsPageStory } from './SettingsPageStory';

const me = (isAdmin: boolean) => ({
  signedIn: true,
  name: 'Sam',
  email: 'sam@example.com',
  photoUrl: null,
  state: 'approved',
  isAdmin,
});

async function signInAs(page: Page, isAdmin: boolean) {
  await page.route('**/api/me', (route) => route.fulfill({ json: me(isAdmin) }));
  await page.route('**/api/admin/people', (route) => route.fulfill({ json: { rows: [] } }));
}

test('settings: section tabs', async ({ mount }) => {
  const component = await mount(<SettingsPage />);

  await expect(component.getByRole('tab')).toHaveText([
    'Phones',
    'Vocabulary',
    'Clean-up',
    'Summaries',
    'Summary templates',
    'Tags',
    'Agents',
    'Webhooks',
    'AI',
    'Usage',
    'Voice profile',
    'People',
    'Sign-in',
    'Storage',
    'Server webhooks',
    'Voice profiles',
  ]);
  await expect(component.getByRole('tab', { name: 'Phones' })).toHaveAttribute(
    'aria-selected',
    'true',
  );
  await component.getByRole('tab', { name: 'People' }).click();
  await expect(component.getByRole('tab', { name: 'People' })).toHaveAttribute(
    'aria-selected',
    'true',
  );
});

test('settings: /settings/summaries opens the Summaries section', async ({ mount }) => {
  const component = await mount(<SettingsPageStory />, {
    hooksConfig: { route: '/settings/summaries' },
  });

  await expect(component.getByRole('tab', { name: 'Summaries' })).toHaveAttribute(
    'aria-selected',
    'true',
  );
  await expect(component.getByTestId('settings-summaries')).toBeAttached();
});

test('settings: /settings/summary-templates opens the Summary templates section', async ({
  mount,
}) => {
  const component = await mount(<SettingsPageStory />, {
    hooksConfig: { route: '/settings/summary-templates' },
  });

  await expect(component.getByRole('tab', { name: 'Summary templates' })).toHaveAttribute(
    'aria-selected',
    'true',
  );
  await expect(component.getByTestId('settings-summary-templates')).toBeAttached();
});

test('settings: /settings/webhooks opens the Webhooks section', async ({ mount, page }) => {
  await signInAs(page, false);
  const component = await mount(<SettingsPageStory />, {
    hooksConfig: { route: '/settings/webhooks' },
  });

  await expect(component.getByRole('tab', { name: 'Webhooks', exact: true })).toHaveAttribute(
    'aria-selected',
    'true',
  );
  await expect(component.getByRole('heading', { name: 'Webhooks', exact: true })).toBeVisible();
});

test('settings: a member sees no This server group', async ({ mount, page }) => {
  await signInAs(page, false);
  const component = await mount(<SettingsPageStory />, {
    hooksConfig: { route: '/settings/webhooks' },
  });

  await expect(component.getByRole('heading', { name: 'You', exact: true })).toBeVisible();
  await expect(component.getByRole('tab')).toHaveText([
    'Phones',
    'Vocabulary',
    'Clean-up',
    'Summaries',
    'Summary templates',
    'Tags',
    'Agents',
    'Webhooks',
    'AI',
    'Usage',
    'Voice profile',
  ]);
  await expect(component.getByRole('heading', { name: 'This server', exact: true })).toHaveCount(0);
  await expect(component.getByRole('tab', { name: 'Server webhooks' })).toHaveCount(0);
  await expect(component.getByRole('tab', { name: 'Voice profiles', exact: true })).toHaveCount(0);
});

test('settings: an admin sees Server webhooks', async ({ mount, page }) => {
  await signInAs(page, true);
  const component = await mount(<SettingsPageStory />, {
    hooksConfig: { route: '/settings/server-webhooks' },
  });

  await expect(component.getByRole('heading', { name: 'This server', exact: true })).toBeVisible();
  await expect(component.getByRole('tab', { name: 'Server webhooks' })).toHaveAttribute(
    'aria-selected',
    'true',
  );
  await expect(
    component.getByText('Every recording on this server', { exact: true }),
  ).toBeVisible();
});

test('settings: opens the tab named in the URL', async ({ mount, page }) => {
  await signInAs(page, false);
  await page.route('**/api/agents', (route) =>
    route.fulfill({
      json: {
        mcpUrl: 'https://scribe.example.com/mcp',
        enabled: true,
        canSwitch: false,
        summaryLabel: null,
        agents: [],
      },
    }),
  );
  const component = await mount(<SettingsPageStory />, {
    hooksConfig: { route: '/settings/agents' },
  });

  await expect(component.getByRole('tab', { name: 'Agents', exact: true })).toHaveAttribute(
    'aria-selected',
    'true',
  );
  await expect(component.getByRole('tab', { name: 'Phones', exact: true })).toHaveAttribute(
    'aria-selected',
    'false',
  );
});

test('settings: shows an Agents tab to a member', async ({ mount, page }) => {
  await signInAs(page, false);
  const component = await mount(<SettingsPageStory />, {
    hooksConfig: { route: '/settings/phones' },
  });

  await expect(component.getByRole('tab', { name: 'Agents', exact: true })).toBeVisible();
});

test('settings: AiAndUsage_ShouldShowForMembersAndAdmins', async ({ mount, page }) => {
  for (const isAdmin of [false, true]) {
    await signInAs(page, isAdmin);
    const component = await mount(<SettingsPageStory />, {
      hooksConfig: { route: '/settings/ai' },
    });
    await expect(component.getByRole('tab', { name: 'AI', exact: true })).toHaveAttribute(
      'aria-selected',
      'true',
    );
    await expect(component.getByTestId('ai-settings')).toBeAttached();
    await component.getByRole('tab', { name: 'Usage', exact: true }).click();
    await expect(component.getByTestId('usage-page')).toBeAttached();
    await component.unmount();
  }
});

test('settings: VoiceProfile_Tab_ShouldMountTheSection', async ({ mount, page }) => {
  await signInAs(page, false);
  await page.route('**/api/voice-profile', (route) =>
    route.fulfill({
      json: JSON.parse(
        readFileSync(
          new URL(
            '../../../contracts/voice-profiles/voice-profile-page-none.json',
            import.meta.url,
          ),
          'utf8',
        ),
      ),
    }),
  );
  const component = await mount(<SettingsPageStory />, {
    hooksConfig: { route: '/settings/phones' },
  });

  await component.getByRole('tab', { name: 'Voice profile', exact: true }).click();

  await expect(component.getByRole('tab', { name: 'Voice profile', exact: true })).toHaveAttribute(
    'aria-selected',
    'true',
  );
  await expect(component.getByTestId('voice-profile-section')).toHaveAttribute(
    'data-state',
    'none',
  );
});

test('settings: an admin sees the Voice profiles tab after Server webhooks', async ({
  mount,
  page,
}) => {
  await signInAs(page, true);
  const component = await mount(<SettingsPageStory />, {
    hooksConfig: { route: '/settings/voice-profiles' },
  });

  await expect(component.getByRole('tab', { name: 'Voice profiles', exact: true })).toHaveAttribute(
    'aria-selected',
    'true',
  );
  await expect(component.getByTestId('admin-voice-section')).toBeAttached();
});

const improveRoute = (page: Page, shown: boolean) =>
  page.route('**/api/settings/improve-transcription', (route) =>
    route.fulfill({
      json: {
        shown,
        joined: false,
        sinceLabel: null,
        canJoin: true,
        needsAudioLabel: null,
      },
    }),
  );

test('settings: Improve transcription and Corrections show for an admin while the server says shown', async ({
  mount,
  page,
}) => {
  await signInAs(page, true);
  await improveRoute(page, true);
  const component = await mount(<SettingsPageStory />, { hooksConfig: { route: '/settings' } });

  await expect(component.getByRole('tab', { name: 'Improve transcription' })).toBeVisible();
  await expect(component.getByRole('tab', { name: 'Corrections' })).toBeVisible();
});

test('settings: Improve transcription is for everyone, Corrections for an admin', async ({
  mount,
  page,
}) => {
  await signInAs(page, false);
  await improveRoute(page, true);
  const component = await mount(<SettingsPageStory />, { hooksConfig: { route: '/settings' } });

  await expect(component.getByRole('tab', { name: 'Improve transcription' })).toBeVisible();
  await expect(component.getByRole('tab', { name: 'Corrections' })).toHaveCount(0);
});

test('settings: with the server switch off an admin keeps Corrections and loses Improve transcription', async ({
  mount,
  page,
}) => {
  await signInAs(page, true);
  await improveRoute(page, false);
  const component = await mount(<SettingsPageStory />, { hooksConfig: { route: '/settings' } });

  await expect(component.getByRole('tab', { name: 'Phones' })).toBeVisible();
  await expect(component.getByRole('tab', { name: 'Corrections' })).toBeVisible();
  await expect(component.getByRole('tab', { name: 'Improve transcription' })).toHaveCount(0);
});

test('settings: with the server switch off a member sees neither entry', async ({
  mount,
  page,
}) => {
  await signInAs(page, false);
  await improveRoute(page, false);
  const component = await mount(<SettingsPageStory />, { hooksConfig: { route: '/settings' } });

  await expect(component.getByRole('tab', { name: 'Phones' })).toBeVisible();
  await expect(component.getByRole('tab', { name: 'Improve transcription' })).toHaveCount(0);
  await expect(component.getByRole('tab', { name: 'Corrections' })).toHaveCount(0);
});

test('settings: when the server switch goes off under the Improve transcription tab, the tab goes', async ({
  mount,
  page,
}) => {
  await signInAs(page, true);
  let off = false;
  await page.route('**/api/settings/improve-transcription', (route) => {
    if (route.request().method() === 'PUT') {
      off = true;
      return route.fulfill({ status: 409, json: { error: 'improve_transcription_off' } });
    }
    return route.fulfill({
      json: { shown: !off, joined: false, sinceLabel: null, canJoin: true, needsAudioLabel: null },
    });
  });
  const component = await mount(<SettingsPageStory />, {
    hooksConfig: { route: '/settings/improve-transcription' },
  });

  await component.getByRole('switch').click();
  await page.getByRole('button', { name: 'Turn on' }).click();

  await expect(component.getByRole('tab', { name: 'Improve transcription' })).toHaveCount(0);
  await expect(component.getByRole('tab', { name: 'Phones' })).toHaveAttribute(
    'aria-selected',
    'true',
  );
});

test('settings: an admin sees Transcription between Storage and Server webhooks', async ({
  mount,
  page,
}) => {
  await signInAs(page, true);
  await page.route('**/api/admin/transcription', (route) =>
    route.fulfill({
      json: JSON.parse(
        readFileSync(
          new URL('../../../contracts/transcription/admin.json', import.meta.url),
          'utf8',
        ),
      ),
    }),
  );
  const component = await mount(<SettingsPageStory />, {
    hooksConfig: { route: '/settings/transcription' },
  });

  await expect(component.getByRole('tab', { name: 'Transcription' })).toHaveAttribute(
    'aria-selected',
    'true',
  );
  await expect(
    component.getByRole('heading', { name: 'Transcription', exact: true }),
  ).toBeVisible();
  await expect(component.getByRole('tab')).toHaveText([
    'Phones',
    'Vocabulary',
    'Clean-up',
    'Summaries',
    'Summary templates',
    'Tags',
    'Agents',
    'Webhooks',
    'AI',
    'Usage',
    'Voice profile',
    'People',
    'Sign-in',
    'Storage',
    'Backups',
    'Transcription',
    'Server webhooks',
    'Voice profiles',
    'Corrections',
    'Feature counts',
  ]);
});

test('settings: a member sees no Transcription', async ({ mount, page }) => {
  await signInAs(page, false);
  const component = await mount(<SettingsPageStory />, {
    hooksConfig: { route: '/settings/webhooks' },
  });

  await expect(component.getByRole('tab', { name: 'Webhooks', exact: true })).toBeVisible();
  await expect(component.getByRole('tab', { name: 'Transcription' })).toHaveCount(0);
});

test('settings: an admin sees Backups between Storage and Transcription', async ({
  mount,
  page,
}) => {
  await signInAs(page, true);
  await page.route('**/api/admin/backups', (route) =>
    route.fulfill({
      json: JSON.parse(
        readFileSync(new URL('../../../contracts/backups/page.json', import.meta.url), 'utf8'),
      ),
    }),
  );
  const component = await mount(<SettingsPageStory />, {
    hooksConfig: { route: '/settings/backups' },
  });

  await expect(component.getByRole('tab', { name: 'Backups', exact: true })).toHaveAttribute(
    'aria-selected',
    'true',
  );
  await expect(component.getByRole('heading', { name: 'Backups', exact: true })).toBeVisible();
  const labels = await component.getByRole('tab').allTextContents();
  expect(labels.slice(labels.indexOf('Storage'), labels.indexOf('Storage') + 3)).toEqual([
    'Storage',
    'Backups',
    'Transcription',
  ]);
});

test('settings: a member sees no Backups', async ({ mount, page }) => {
  await signInAs(page, false);
  const component = await mount(<SettingsPageStory />, {
    hooksConfig: { route: '/settings/backups' },
  });

  await expect(component.getByRole('tab', { name: 'Phones' })).toHaveAttribute(
    'aria-selected',
    'true',
  );
  await expect(component.getByRole('tab', { name: 'Backups' })).toHaveCount(0);
});
