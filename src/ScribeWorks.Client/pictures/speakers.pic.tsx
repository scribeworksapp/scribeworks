import { recordingApi, WEEKLY_PLANNING_ID } from './sample';
import { WEEKLY_PLANNING_CLEANED } from './sample/cleanup';
import { scene } from './scene';

const route = `/recordings/${WEEKLY_PLANNING_ID}`;
const ready = 'The team will cut the 1.4 release candidate on Tuesday at noon.';
const api = recordingApi(WEEKLY_PLANNING_CLEANED);

scene({
  name: 'speakers-card',
  route,
  api,
  ready,
  height: 860,
  act: async (page) => {
    await page.getByRole('button', { name: 'Actions for Priya Nair' }).click();
    await page.getByRole('menuitem', { name: /Merge into/ }).waitFor();
  },
});

scene({
  name: 'speakers-move',
  route,
  api,
  ready,
  height: 860,
  act: async (page) => {
    await page.getByRole('button', { name: 'Raw', exact: true }).click();
    const first = page.getByRole('checkbox').first();
    await first.evaluate((el) => {
      window.scrollTo(0, el.getBoundingClientRect().top + window.scrollY - 200);
    });
    await page.getByRole('checkbox').nth(2).check();
    await page.getByRole('checkbox').nth(3).check();
    await page.getByRole('button', { name: /Move to/ }).click();
    await page.getByRole('menu', { name: /^Move \d+ lines? to/ }).waitFor();
  },
});

scene({
  name: 'speakers-identify-again',
  route,
  api,
  ready,
  height: 1080,
  act: async (page) => {
    await page.getByRole('button', { name: 'Identify again' }).click();
    await page.getByRole('dialog', { name: 'Identify speakers again?' }).waitFor();
  },
});
