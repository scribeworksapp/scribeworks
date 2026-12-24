import { useLocalSearchParams } from 'expo-router';
import * as WebBrowser from 'expo-web-browser';
import { type ComponentRef, useEffect, useRef, useState } from 'react';
import {
  Image,
  type ImageSourcePropType,
  Keyboard,
  KeyboardAvoidingView,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import appIcon from '../../../assets/app-icon-1024.png';
import { appVersionHeader } from '../../auth/appVersionHeader';
import { exchangeHeaders } from '../../auth/requestHeaders';
import { appVersion } from '../../settings/summaries/about';
import { ExchangeError, exchangeCode } from '../../signIn/exchange';
import { EntraSignInError, type EntraTokens } from '../../signIn/entra/EntraSignIn';
import {
  challengeFor,
  httpRefused,
  probeServer,
  newState,
  newVerifier,
  normaliseOrigin,
  parseRedirect,
  SIGN_IN_REDIRECT,
  signInUrl,
} from '../../signIn/handoff';
import { useServices } from '../../services/ServicesProvider';
import { Button, fonts, radius, space, type, useTheme } from '../../theme';
import { FinishingSteps, type FinishingDetails, type StepState } from './FinishingSteps';
import { screenTestIds } from '../screenTestIds';
import { deviceName, randomBytes, sha256Base64 } from './handoffDevice';
import { signInTestIds } from './testIds';

// Metro gives an image import as a number, the design-parity harness (Vite) as a URL; the app's own types say string.
// The repo's self-hosting notes (the README's Deploy section).
export const SELF_HOST_URL = 'https://github.com/scribeworksapp/scribeworks#deploy';

const GENERIC_ERROR: Failure = { title: "Couldn't sign in.", text: 'Try again.' };

// P12 and S10–S12: one message in words with an icon, never colour alone. S9 (cancelled) is a quiet note instead.
type Failure = { title: string; text: string };
type Steps = Record<'server' | 'signedIn' | 'phoneKey' | 'ready', StepState>;

const EXPIRED: Failure = {
  title: 'Sign-in expired.',
  text: 'The sign-in link only lasts a few minutes. Start again. Nothing was saved on this phone.',
};
const hostOf = (origin: string): string => origin.replace(/^https?:\/\//, '');
const notAServer = (origin: string): Failure => ({
  title: '',
  text: `${hostOf(origin)} didn't answer as a ScribeWorks server. Check the address.`,
});
const wrongServer = (origin: string): Failure => ({
  title: '',
  text: `That reply didn't come from ${hostOf(origin)}, so it was ignored.`,
});

const SIGNED_OUT_NOTICE = 'This phone was signed out on the web.';
const CANCELLED_NOTICE = 'Sign-in cancelled';
const PENDING_MESSAGE = "An admin hasn't approved this account yet. Nothing uploads until they do.";
const ENTRA_NOT_SET_UP: Failure = {
  title: '',
  text: "This server is behind Microsoft sign-in but isn't set up for the ScribeWorks app yet. Ask your admin.",
};

// P1: the person types their server, signs in with Google in the system browser (PKCE handoff, C4) and comes back with a
// device session, which the gate then shows the app for.
export function SignInScreen() {
  const { colors } = useTheme();
  const { session, entraSignIn, entraTokens } = useServices();
  const [typed, setTyped] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<Failure | null>(null);
  const [cancelled, setCancelled] = useState(false);
  const [steps, setSteps] = useState<(Steps & FinishingDetails) | null>(null);
  const [pending, setPending] = useState(false);
  const { notice } = useLocalSearchParams<{ notice?: string }>();
  const origin = normaliseOrigin(typed);
  const scroll = useRef<ComponentRef<typeof ScrollView>>(null);
  // SCR-1362: where the form ends in the scroll content, how tall the visible part is, and whether the keyboard is up.
  const room = useRef({ blockY: 0, formBottom: 0, viewport: 0, keyboard: false });

  // With the keyboard up the page is shorter than the content on a small phone; scroll so the field, the button and
  // any message under it sit just above the keyboard.
  function keepFormInView() {
    const { blockY, formBottom, viewport, keyboard } = room.current;
    if (!keyboard || viewport === 0) return;
    scroll.current?.scrollTo({
      y: Math.max(0, blockY + formBottom + space.l - viewport),
      animated: false,
    });
  }

  useEffect(() => {
    const up = () => {
      room.current.keyboard = true;
      keepFormInView();
    };
    const down = () => {
      room.current.keyboard = false;
    };
    const subs = [
      Keyboard.addListener('keyboardWillShow', up),
      Keyboard.addListener('keyboardDidShow', up),
      Keyboard.addListener('keyboardDidHide', down),
    ];
    return () => subs.forEach((sub) => sub.remove());
  }, []);

  function fail(failure: Failure) {
    setSteps(null);
    setError(failure);
  }

  async function signIn(server: string) {
    setBusy(true);
    setError(null);
    setCancelled(false);
    setPending(false);
    try {
      // S12: ask the typed address before the browser opens.
      const probe = await probeServer(fetch, server, appVersionHeader(appVersion().version));
      if (probe.kind === 'not-scribeworks') return fail(notAServer(server));

      const verifier = newVerifier(randomBytes);
      const state = newState(randomBytes);
      const challenge = await challengeFor(verifier, sha256Base64);
      const url = signInUrl(server, { challenge, state, deviceName: deviceName() });
      const result = await WebBrowser.openAuthSessionAsync(url, SIGN_IN_REDIRECT);
      // S9: closing the browser sheet is a quiet return.
      if (result.type === 'cancel' || result.type === 'dismiss') return setCancelled(true);
      if (result.type !== 'success') return fail(GENERIC_ERROR);

      const redirect = parseRedirect(result.url, { state, origin: server });
      if (redirect.kind === 'cancelled') return setCancelled(true);
      // S11: nothing is exchanged, so the verifier never leaves the phone.
      if (redirect.kind === 'foreign') return fail(wrongServer(server));
      if (redirect.kind === 'incomplete') return fail(GENERIC_ERROR);

      if (probe.kind === 'entra-app-proxy' && !redirect.entra) return fail(ENTRA_NOT_SET_UP);

      let entra: EntraTokens | null = null;
      if (redirect.entra) {
        try {
          entra = await entraSignIn.signIn(redirect.entra);
        } catch (error) {
          if (error instanceof EntraSignInError && error.code === 'cancelled') {
            return setCancelled(true);
          }
          return fail(GENERIC_ERROR);
        }
      }

      setSteps({
        server: 'done',
        signedIn: 'done',
        phoneKey: 'running',
        ready: 'waiting',
        host: hostOf(server),
      });
      const stored = await exchangeCode(fetch, server, redirect.code, verifier, {
        ...appVersionHeader(appVersion().version),
        ...(entra ? exchangeHeaders(entra.accessToken) : {}),
      });
      if (entra) {
        entraTokens.setRefreshToken(entra.refreshToken);
        entraTokens.setAccess({
          accessToken: entra.accessToken,
          expiresAt: entra.expiresAt,
        });
      }
      const sessionToStore = redirect.entra ? { ...stored, entra: redirect.entra } : stored;
      setSteps({
        server: 'done',
        signedIn: 'done',
        phoneKey: 'done',
        ready: 'done',
        host: hostOf(server),
        name: stored.me.name ?? undefined,
        email: stored.me.email ?? undefined,
      });
      setPending(stored.me.state === 'pending');
      await session.set(sessionToStore);
    } catch (failure) {
      // S10: an expired or reused code.
      const expired = failure instanceof ExchangeError && failure.code === 'sign_in_expired';
      fail(expired ? EXPIRED : GENERIC_ERROR);
    } finally {
      setBusy(false);
    }
  }

  return (
    // SCR-1362: the page shrinks to the room above the keyboard and scrolls, so a short phone never hides the field.
    <KeyboardAvoidingView
      behavior="padding"
      style={[styles.root, { backgroundColor: colors.ground }]}
      testID={screenTestIds.signIn}
    >
      <ScrollView
        ref={scroll}
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={styles.content}
        onLayout={(e) => {
          room.current.viewport = e.nativeEvent.layout.height;
          keepFormInView();
        }}
      >
        <View
          style={styles.block}
          onLayout={(e) => {
            room.current.blockY = e.nativeEvent.layout.y;
            keepFormInView();
          }}
        >
          <View style={styles.head}>
            <Image
              source={appIcon as unknown as ImageSourcePropType}
              style={styles.logo}
              accessibilityIgnoresInvertColors
            />
            <Text style={[styles.title, { color: colors.ink }]}>ScribeWorks</Text>
            <Text style={[styles.tagline, { color: colors.inkMuted }]}>
              Record anything. Transcribed on this phone, stored on your own server.
            </Text>
          </View>
          {steps ? (
            <FinishingSteps {...steps} />
          ) : (
            <View
              style={styles.form}
              onLayout={(e) => {
                room.current.formBottom = e.nativeEvent.layout.y + e.nativeEvent.layout.height;
                keepFormInView();
              }}
            >
              {notice === 'signed_out' && !error && !cancelled ? (
                <Text
                  testID={signInTestIds.notice}
                  style={[styles.note, { color: colors.inkMuted }]}
                >
                  {SIGNED_OUT_NOTICE}
                </Text>
              ) : null}
              <Text style={[styles.label, { color: colors.inkMuted }]}>Your server</Text>
              <TextInput
                testID={signInTestIds.server}
                accessibilityLabel="Your server"
                value={typed}
                onChangeText={setTyped}
                autoCapitalize="none"
                autoCorrect={false}
                keyboardType="url"
                placeholder="scribe.example.com"
                placeholderTextColor={colors.inkFaint}
                style={[
                  styles.input,
                  {
                    color: colors.ink,
                    backgroundColor: colors.panel,
                    borderColor: colors.edgeStrong,
                  },
                ]}
              />
              {httpRefused(typed) ? (
                <Text
                  testID={signInTestIds.httpRefused}
                  style={[type.small, { color: colors.danger }]}
                >
                  Use an https address. Plain http works only for servers on your own computer or
                  network.
                </Text>
              ) : null}
              <Button
                testID={signInTestIds.signIn}
                label={error ? 'Sign in again' : 'Sign in'}
                variant="primary"
                busy={busy}
                disabled={origin === null}
                onPress={() => origin && void signIn(origin)}
              />
              {cancelled ? (
                <Text
                  testID={signInTestIds.notice}
                  style={[styles.note, { color: colors.inkMuted }]}
                >
                  {CANCELLED_NOTICE}
                </Text>
              ) : null}
              {error ? (
                <View style={styles.failure}>
                  <Text style={[type.small, { color: colors.danger }]}>{'\u26A0'}</Text>
                  <Text
                    testID={signInTestIds.error}
                    accessibilityRole="alert"
                    style={[styles.failureText, { color: colors.danger }]}
                  >
                    {error.title ? (
                      <Text style={{ fontFamily: fonts.bold }}>{error.title} </Text>
                    ) : null}
                    {error.text}
                  </Text>
                </View>
              ) : null}
              {error ? (
                <Text
                  testID={signInTestIds.anotherServer}
                  accessibilityRole="link"
                  onPress={() => {
                    setTyped('');
                    setError(null);
                  }}
                  style={[styles.note, styles.link, { color: colors.signalText }]}
                >
                  Use another server
                </Text>
              ) : null}
            </View>
          )}
          {pending ? (
            <Text testID={signInTestIds.pending} style={[styles.note, { color: colors.inkMuted }]}>
              {PENDING_MESSAGE}
            </Text>
          ) : null}
          <Text style={[styles.note, { color: colors.inkMuted }]}>
            New accounts wait until an admin approves them.
          </Text>
          <Text style={[styles.note, { color: colors.inkMuted }]}>
            No server?{' '}
            <Text
              testID={signInTestIds.selfHost}
              accessibilityRole="link"
              onPress={() => void WebBrowser.openBrowserAsync(SELF_HOST_URL)}
              style={[styles.link, { color: colors.signalText }]}
            >
              How to run one
            </Text>
          </Text>
        </View>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

// Sizes from p1-sign-in-light.png: a 56 dp icon, the screen title, small type for the rest, a 48 dp field.
const styles = StyleSheet.create({
  root: { flex: 1 },
  content: {
    flexGrow: 1,
    justifyContent: 'center',
    paddingHorizontal: space.xxl,
    paddingBottom: 72,
  },
  block: { gap: space.s },
  head: { alignItems: 'center', gap: space.m, marginBottom: space.l },
  logo: { width: 56, height: 56, borderRadius: 14 },
  title: { ...type.screen, textAlign: 'center' },
  tagline: { ...type.small, textAlign: 'center' },
  form: { gap: space.s },
  label: { ...type.small, fontFamily: fonts.bold },
  input: {
    ...type.body,
    borderWidth: 1,
    borderRadius: radius.control,
    height: 48,
    paddingHorizontal: space.l,
  },
  failure: { flexDirection: 'row', gap: space.s },
  failureText: { ...type.small, flex: 1 },
  note: { ...type.small, textAlign: 'center' },
  link: { fontFamily: fonts.bold },
});
