import * as WebBrowser from 'expo-web-browser';
import { useState } from 'react';
import {
  Image,
  type ImageSourcePropType,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import appIcon from '../../../assets/app-icon-1024.png';
import { ExchangeError, exchangeCode } from '../../signIn/exchange';
import {
  challengeFor,
  httpRefused,
  newState,
  newVerifier,
  normaliseOrigin,
  parseRedirect,
  SIGN_IN_REDIRECT,
  signInUrl,
} from '../../signIn/handoff';
import { useServices } from '../../services/ServicesProvider';
import { fonts, useTheme } from '../../theme';
import { screenTestIds } from '../screenTestIds';
import { deviceName, randomBytes, sha256Base64 } from './handoffDevice';
import { signInTestIds } from './testIds';

// Metro gives an image import as a number, the design-parity harness (Vite) as a URL; the app's own types say string.
// The repo's self-hosting notes (the README's Deploy section).
export const SELF_HOST_URL = 'https://github.com/scribeworksapp/scribeworks#deploy';

const GENERIC_ERROR = "Couldn't sign in. Try again.";

// P1: the person types their server, signs in with Google in the system browser (PKCE handoff, C4) and comes back with a
// device session, which the gate then shows the app for.
export function SignInScreen() {
  const { colors } = useTheme();
  const { session } = useServices();
  const [typed, setTyped] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const origin = normaliseOrigin(typed);

  async function signIn(server: string) {
    setBusy(true);
    setError(null);
    try {
      const verifier = newVerifier(randomBytes);
      const state = newState(randomBytes);
      const challenge = await challengeFor(verifier, sha256Base64);
      const url = signInUrl(server, { challenge, state, deviceName: deviceName() });
      const result = await WebBrowser.openAuthSessionAsync(url, SIGN_IN_REDIRECT);
      // Closing the browser is a quiet return.
      if (result.type === 'cancel' || result.type === 'dismiss') return;
      if (result.type !== 'success') return setError(GENERIC_ERROR);

      const redirect = parseRedirect(result.url, { state, origin: server });
      if (redirect.kind === 'cancelled') return;
      if (redirect.kind === 'foreign') {
        return setError(`Sign-in didn't come from ${server}. Try again.`);
      }
      if (redirect.kind === 'incomplete') return setError(GENERIC_ERROR);

      await session.set(await exchangeCode(fetch, server, redirect.code, verifier));
    } catch (failure) {
      const expired = failure instanceof ExchangeError && failure.code === 'sign_in_expired';
      setError(expired ? 'That sign-in expired. Try again.' : GENERIC_ERROR);
    } finally {
      setBusy(false);
    }
  }

  const disabled = origin === null || busy;
  return (
    <View style={[styles.root, { backgroundColor: colors.ground }]} testID={screenTestIds.signIn}>
      <View style={styles.block}>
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
        <View style={styles.form}>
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
              { color: colors.ink, backgroundColor: colors.panel, borderColor: colors.edgeStrong },
            ]}
          />
          {httpRefused(typed) ? (
            <Text
              testID={signInTestIds.httpRefused}
              style={{ color: colors.danger, fontFamily: fonts.regular }}
            >
              Use an https address. Plain http works only for servers on your own computer or
              network.
            </Text>
          ) : null}
          <Pressable
            testID={signInTestIds.signIn}
            accessibilityRole="button"
            accessibilityState={{ disabled }}
            disabled={disabled}
            onPress={() => origin && void signIn(origin)}
            style={[styles.button, { backgroundColor: colors.signal, opacity: disabled ? 0.5 : 1 }]}
          >
            <Text style={[styles.buttonLabel, { color: colors.signalInk }]}>
              Continue with Google
            </Text>
          </Pressable>
          {error ? (
            <Text
              testID={signInTestIds.error}
              style={{ color: colors.danger, fontFamily: fonts.regular }}
            >
              {error}
            </Text>
          ) : null}
        </View>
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
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, justifyContent: 'center', paddingHorizontal: 24, paddingBottom: 72 },
  block: { gap: 12 },
  head: { alignItems: 'center', gap: 24, marginBottom: 16 },
  logo: { width: 68, height: 68, borderRadius: 18 },
  title: { fontSize: 36, fontFamily: fonts.bold, textAlign: 'center' },
  tagline: { fontSize: 16, fontFamily: fonts.regular, textAlign: 'center', lineHeight: 24 },
  form: { gap: 12 },
  label: { fontSize: 15, fontFamily: fonts.bold },
  input: {
    borderWidth: 1,
    borderRadius: 14,
    height: 54,
    paddingHorizontal: 16,
    fontSize: 17,
    fontFamily: fonts.regular,
  },
  button: { borderRadius: 14, height: 56, alignItems: 'center', justifyContent: 'center' },
  buttonLabel: { fontSize: 17, fontFamily: fonts.regular },
  note: { fontSize: 15, fontFamily: fonts.regular, textAlign: 'center', lineHeight: 24 },
  link: { fontFamily: fonts.bold },
});
