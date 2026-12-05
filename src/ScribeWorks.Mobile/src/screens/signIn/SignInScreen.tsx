import * as WebBrowser from 'expo-web-browser';
import { useState } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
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
import { useTheme } from '../../theme';
import { screenTestIds } from '../screenTestIds';
import { deviceName, randomBytes, sha256Base64 } from './handoffDevice';
import { signInTestIds } from './testIds';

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
      <Text style={[styles.title, { color: colors.ink }]}>ScribeWorks</Text>
      <Text style={[styles.centre, { color: colors.inkMuted }]}>
        Record anything. Transcribed on this phone, kept on your own server.
      </Text>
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
        <Text testID={signInTestIds.httpRefused} style={{ color: colors.danger }}>
          Use an https address. Plain http works only for servers on your own computer or network.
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
        <Text style={{ color: colors.signalInk, fontWeight: '600' }}>Continue with Google</Text>
      </Pressable>
      {error ? (
        <Text testID={signInTestIds.error} style={{ color: colors.danger }}>
          {error}
        </Text>
      ) : null}
      <Text style={[styles.centre, { color: colors.inkMuted }]}>
        New accounts wait until an admin approves them.
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, justifyContent: 'center', padding: 24, gap: 12 },
  title: { fontSize: 32, fontWeight: '700', textAlign: 'center' },
  centre: { textAlign: 'center' },
  label: { fontWeight: '600' },
  input: { borderWidth: 1, borderRadius: 12, padding: 14, fontSize: 16 },
  button: { borderRadius: 12, padding: 16, alignItems: 'center' },
});
