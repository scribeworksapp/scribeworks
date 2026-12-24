import { createRoot, type Root } from 'react-dom/client';
import { ServicesProvider } from '../src/services/ServicesProvider';
import iconFont from '@expo/vector-icons/build/vendor/react-native-vector-icons/Fonts/MaterialCommunityIcons.ttf?url';
import notoBold from '@expo-google-fonts/noto-sans/700Bold/NotoSans_700Bold.ttf?url';
import notoMedium from '@expo-google-fonts/noto-sans/500Medium/NotoSans_500Medium.ttf?url';
import notoRegular from '@expo-google-fonts/noto-sans/400Regular/NotoSans_400Regular.ttf?url';
import notoSemiBold from '@expo-google-fonts/noto-sans/600SemiBold/NotoSans_600SemiBold.ttf?url';
import { FeedbackRoot } from '../src/theme/FeedbackRoot';
import { PhoneChrome } from './chrome';
import { harness, resetHarness } from './harnessState';
import { scenarios } from './scenarios';
import { createServices } from './stubs/createServices';

// The icon font and the four Noto Sans weights the app loads at startup, by the family names in src/theme (`fonts`).
const faces: [string, string][] = [
  ['material-community', iconFont],
  ['NotoSans_400Regular', notoRegular],
  ['NotoSans_500Medium', notoMedium],
  ['NotoSans_600SemiBold', notoSemiBold],
  ['NotoSans_700Bold', notoBold],
];
const fontStyle = document.createElement('style');
fontStyle.textContent = faces
  .map(
    ([family, url]) =>
      `@font-face { font-family: '${family}'; src: url('${url}') format('truetype'); }`,
  )
  .join('\n');
document.head.append(fontStyle);

const phone = document.getElementById('phone')!;
const realFetch = window.fetch;
let root: Root | undefined;

// Draws the scenario a query names: ?screen=<scenario name>, with ?width=<dp> for the phone frame's width (default 412,
// height unchanged), ?fontScale=<n>, and ?live=<value>, which a seed reads. It sets data-ready on the phone once the screen
// has settled; the spec waits for it.
//
// The page calls it once for its own URL. A stability sweep calls it again for every value, which saves a page load each
// time, so it starts from nothing: a new React root, new fakes, and the harness, window.fetch and scroll as on a fresh page.
// State a scenario keeps anywhere else (a module variable its seed doesn't set, a patched global) would leak into the next.
async function showScreen(search: string) {
  const query = new URLSearchParams(search);
  delete phone.dataset.ready;
  root?.unmount();
  root = undefined;
  resetHarness();
  window.fetch = realFetch;
  window.scrollTo(0, 0);
  phone.scrollTo(0, 0);
  const width = Number(query.get('width'));
  phone.style.width = width > 0 ? `${width}px` : '';
  harness.live = query.get('live');
  harness.fontScale = Number(query.get('fontScale') ?? 1);

  const name = query.get('screen') ?? '';
  const scenario = (scenarios as Record<string, (typeof scenarios)[keyof typeof scenarios]>)[name];
  if (!scenario) return void (phone.dataset.ready = `unknown screen ${name}`);
  await Promise.all(faces.map(([family]) => document.fonts.load(`16px ${family}`, 'Aa\u{F0000}')));
  harness.params = { ...scenario.params };
  // A whole new set of fakes: the ones ServicesProvider falls back to are one instance for the life of the page.
  const overrides = { ...createServices(), ...(await scenario.seed?.()) };
  const { Screen } = scenario;
  root = createRoot(document.getElementById('root')!);
  // No StrictMode: the app doesn't use it, and react-native-web's Modal loses its portal when its effects run twice
  // with no state change after mounting (a sheet with an empty name input never showed).
  root.render(
    <>
      <FeedbackRoot>
        <ServicesProvider overrides={overrides}>
          <PhoneChrome scenario={scenario}>
            <Screen />
          </PhoneChrome>
        </ServicesProvider>
      </FeedbackRoot>
    </>,
  );
  await new Promise((resolve) => setTimeout(resolve, 300));
  await scenario.after?.();
  await document.fonts.ready;
  phone.dataset.ready = 'yes';
}

window.showScreen = showScreen;
void showScreen(location.search);
