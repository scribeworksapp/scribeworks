import { createRoot } from 'react-dom/client';
import { ServicesProvider } from '../src/services/ServicesProvider';
import iconFont from '@expo/vector-icons/build/vendor/react-native-vector-icons/Fonts/MaterialCommunityIcons.ttf?url';
import notoBold from '@expo-google-fonts/noto-sans/700Bold/NotoSans_700Bold.ttf?url';
import notoMedium from '@expo-google-fonts/noto-sans/500Medium/NotoSans_500Medium.ttf?url';
import notoRegular from '@expo-google-fonts/noto-sans/400Regular/NotoSans_400Regular.ttf?url';
import notoSemiBold from '@expo-google-fonts/noto-sans/600SemiBold/NotoSans_600SemiBold.ttf?url';
import { FeedbackRoot } from '../src/theme/FeedbackRoot';
import { PhoneChrome } from './chrome';
import { harness } from './harnessState';
import { scenarios } from './scenarios';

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

// ?screen=<scenario name>. The page sets data-ready on the phone once the screen has settled; the spec waits for it.
async function main() {
  const query = new URLSearchParams(location.search);
  const name = query.get('screen') ?? '';
  const scenario = (scenarios as Record<string, (typeof scenarios)[keyof typeof scenarios]>)[name];
  const phone = document.getElementById('phone')!;
  // ?width=<dp> sets the phone frame's width (default 412, height unchanged); ?live=<value> is read by a seed.
  const width = Number(query.get('width'));
  if (width > 0) phone.style.width = `${width}px`;
  harness.live = query.get('live');
  if (!scenario) return void (phone.dataset.ready = `unknown screen ${name}`);
  await Promise.all(faces.map(([family]) => document.fonts.load(`16px ${family}`, 'Aa\u{F0000}')));
  harness.params = { ...scenario.params };
  const overrides = (await scenario.seed?.()) ?? {};
  const { Screen } = scenario;
  // No StrictMode: the app doesn't use it, and react-native-web's Modal loses its portal when its effects run twice
  // with no state change after mounting (a sheet with an empty name input never showed).
  createRoot(document.getElementById('root')!).render(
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

void main();
