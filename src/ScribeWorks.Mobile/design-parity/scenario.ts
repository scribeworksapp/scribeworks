import type { Page } from '@playwright/test';
import type { Services } from '../src/services/Services';

export interface Scenario {
  Screen: () => React.JSX.Element | null;
  // The route params the expo-router stub returns (`{ group }` for GroupScreen, `{ step, mode }` for SetupScreen). They are
  // set before the seed runs, so a seed that sets `harness.params` itself still wins.
  params?: Record<string, string>;
  // Seeds the fakes; the returned overrides go to ServicesProvider.
  seed?: () => Promise<Partial<Services>>;
  // Runs once the screen is mounted (drives the recorder meter, for example).
  after?: () => Promise<void>;
  // A sheet is mounted on the page body, not inside the phone, so it is shot as the whole page (the page is the phone's
  // size) once the text `ready` shows. `open` drives the page to the sheet first, when the scenario does not open it.
  sheet?: { open?(page: Page): Promise<void>; ready: string };
  // A2b draws static chrome around the screen at C1 sizes: a header bar and a tab bar.
  nav?: { title: string; back?: boolean };
  tabBar?: 'recordings' | 'sources' | 'settings';
  // A2b also shoots the scenario at font scale 1.3 (D19), honouring maxFontSizeMultiplier.
  fontScale13?: boolean;
}
