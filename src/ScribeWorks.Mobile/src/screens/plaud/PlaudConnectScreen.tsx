import { useRouter } from 'expo-router';
import { useEffect, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import type { DiscoveredDevice } from '../../core/sources/DeviceSource';
import { requestBluetoothAccess } from '../../plaud/ble/bluetoothAccess';
import {
  PlaudBadLoginError,
  PlaudNetworkError,
  PlaudSerialNotOnAccountError,
} from '../../plaud/unlock/plaudErrors';
import { useServices } from '../../services/ServicesProvider';
import { useTheme } from '../../theme';
import { screenTestIds } from '../screenTestIds';

const unsupportedProtocol = 30;

function unlockError(error: unknown): string {
  if (error instanceof PlaudBadLoginError) return 'Plaud rejected that email or password.';
  if (error instanceof PlaudSerialNotOnAccountError) {
    return "This device isn't on that Plaud account.";
  }
  if (error instanceof PlaudNetworkError) return "Couldn't reach Plaud. Check your connection.";
  return "Couldn't unlock the device.";
}

// P7: scan, pick the device, check its protocol, unlock once with the Plaud login, and see it listed.
export function PlaudConnectScreen() {
  const { colors } = useTheme();
  const router = useRouter();
  const { deviceDiscovery, deviceSources } = useServices();
  const [found, setFound] = useState<DiscoveredDevice[]>([]);
  const [scanning, setScanning] = useState(true);
  const [pickedId, setPickedId] = useState<string | null>(null);
  const [asking, setAsking] = useState(false);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [, rerender] = useState(0);
  const [bluetoothMessage, setBluetoothMessage] = useState<string | null>(null);

  useEffect(() => deviceSources.subscribe(() => rerender((n) => n + 1)), [deviceSources]);

  useEffect(() => {
    const controller = new AbortController();
    setScanning(true);
    setBluetoothMessage(null);
    void requestBluetoothAccess()
      .then((access) => {
        if (controller.signal.aborted) return;
        if (!access.granted) {
          setBluetoothMessage(access.message);
          setScanning(false);
          return;
        }
        return deviceDiscovery
          .scan(controller.signal, (device) =>
            setFound((list) =>
              list.some((d) => d.id === device.id)
                ? list.map((d) => (d.id === device.id ? device : d))
                : [...list, device],
            ),
          )
          .catch(() => undefined)
          .finally(() => {
            if (!controller.signal.aborted) setScanning(false);
          });
      })
      .catch(() => setScanning(false));
    return () => controller.abort();
  }, [deviceDiscovery]);

  const picked = found.find((d) => d.id === pickedId) ?? null;
  const connected = picked ? deviceSources.get(picked.id)?.unlocked === true : false;
  const unsupported = (picked?.protocolVersion ?? 0) >= unsupportedProtocol;

  const pick = (device: DiscoveredDevice) => {
    setPickedId(device.id);
    setAsking(false);
    setError(null);
  };

  const unlock = async () => {
    if (!picked || busy) return;
    setBusy(true);
    setError(null);
    try {
      await deviceSources.add(picked).unlock({ email: email.trim(), password });
      setPassword('');
      setAsking(false);
    } catch (e) {
      setError(unlockError(e));
    } finally {
      setBusy(false);
    }
  };

  const text = { color: colors.inkMuted, fontSize: 16, lineHeight: 24 };
  const heading = [styles.heading, { color: colors.ink }];

  return (
    <ScrollView
      style={{ backgroundColor: colors.ground }}
      contentContainerStyle={styles.content}
      testID={screenTestIds.plaudConnect}
    >
      <Text style={heading}>Find it</Text>
      {bluetoothMessage ? (
        <Text
          accessibilityRole="alert"
          style={{ color: colors.danger, fontSize: 16, lineHeight: 24 }}
        >
          {bluetoothMessage}
        </Text>
      ) : null}
      {found.length === 0 && !bluetoothMessage ? (
        <Text style={text}>
          {scanning ? 'Looking for a Plaud nearby…' : 'No Plaud found. Wake it and try again.'}
        </Text>
      ) : null}
      {found.map((device) => {
        const isConnected = deviceSources.get(device.id)?.unlocked === true;
        return (
          <Pressable
            key={device.id}
            accessibilityRole="button"
            accessibilityState={{ selected: device.id === pickedId }}
            testID={`found-${device.id}`}
            onPress={() => pick(device)}
            style={[
              styles.card,
              {
                backgroundColor: colors.panel,
                borderColor: device.id === pickedId ? colors.ok : colors.edge,
              },
            ]}
          >
            <View style={styles.grow}>
              <Text style={[styles.name, { color: colors.ink }]}>{device.name}</Text>
              {device.protocolVersion === undefined ? null : (
                <Text
                  style={{ color: colors.inkMuted }}
                >{`Protocol ${device.protocolVersion}`}</Text>
              )}
            </View>
            <Text style={[styles.pill, { color: colors.ok, backgroundColor: colors.okSoft }]}>
              {isConnected ? 'Connected' : 'Found'}
            </Text>
          </Pressable>
        );
      })}

      {picked ? (
        <>
          <Text style={heading}>Check it can work offline</Text>
          {unsupported ? (
            <View style={[styles.note, { backgroundColor: colors.waitSoft }]}>
              <Text style={[styles.noteTitle, { color: colors.wait }]}>
                This firmware isn&apos;t supported yet
              </Text>
              <Text style={{ color: colors.wait, fontSize: 16, lineHeight: 24 }}>
                Protocol {picked.protocolVersion} needs the Plaud cloud. Try again after an update
                to ScribeWorks.
              </Text>
            </View>
          ) : (
            <View style={[styles.note, { backgroundColor: colors.okSoft }]}>
              <Text style={[styles.noteTitle, { color: colors.ok }]}>
                {`Protocol ${picked.protocolVersion ?? '?'}: supported`}
              </Text>
              <Text style={{ color: colors.ok, fontSize: 16, lineHeight: 24 }}>
                After unlocking, ScribeWorks talks to the device directly. No Plaud servers.
              </Text>
            </View>
          )}
        </>
      ) : null}

      {picked && !unsupported && !connected ? (
        <>
          <Text style={heading}>Unlock, once</Text>
          <Text style={text}>
            The device only shares recordings with a key tied to your Plaud account. Sign in to
            Plaud once to get it. ScribeWorks stores the key on this phone and never contacts Plaud
            again.
          </Text>
          {asking ? (
            <View style={styles.form}>
              <TextInput
                accessibilityLabel="Plaud email"
                autoCapitalize="none"
                autoCorrect={false}
                keyboardType="email-address"
                placeholder="Plaud email"
                placeholderTextColor={colors.inkFaint}
                value={email}
                onChangeText={setEmail}
                style={[styles.input, { color: colors.ink, borderColor: colors.edgeStrong }]}
              />
              <TextInput
                accessibilityLabel="Plaud password"
                autoCapitalize="none"
                autoCorrect={false}
                secureTextEntry
                placeholder="Plaud password"
                placeholderTextColor={colors.inkFaint}
                value={password}
                onChangeText={setPassword}
                style={[styles.input, { color: colors.ink, borderColor: colors.edgeStrong }]}
              />
              {error ? (
                <Text accessibilityRole="alert" style={{ color: colors.danger, fontSize: 16 }}>
                  {error}
                </Text>
              ) : null}
              <Pressable
                accessibilityRole="button"
                disabled={busy || email.trim() === '' || password === ''}
                onPress={() => void unlock()}
                style={[styles.button, { backgroundColor: colors.signal, opacity: busy ? 0.6 : 1 }]}
              >
                <Text style={{ color: colors.signalInk, fontSize: 18 }}>
                  {busy ? 'Unlocking…' : 'Unlock'}
                </Text>
              </Pressable>
            </View>
          ) : (
            <Pressable
              accessibilityRole="button"
              onPress={() => setAsking(true)}
              style={[styles.button, { backgroundColor: colors.signal }]}
            >
              <Text style={{ color: colors.signalInk, fontSize: 18 }}>
                Sign in to Plaud to unlock
              </Text>
            </Pressable>
          )}
          <Text style={{ color: colors.inkMuted }}>
            Your Plaud password goes to Plaud only and isn&apos;t stored.
          </Text>
        </>
      ) : null}

      {picked && connected ? (
        <>
          <Text style={heading}>Copy recordings</Text>
          <Text style={text}>
            {picked.name} is connected. New recordings are copied after that.
          </Text>
          <Pressable
            accessibilityRole="button"
            onPress={() => router.push(`/plaud/${picked.id}`)}
            style={[styles.button, { backgroundColor: colors.signal }]}
          >
            <Text style={{ color: colors.signalInk, fontSize: 18 }}>Open {picked.name}</Text>
          </Pressable>
        </>
      ) : null}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  content: { padding: 20, gap: 12 },
  heading: { fontSize: 20, fontWeight: '700', marginTop: 8 },
  card: {
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1,
    borderRadius: 14,
    padding: 16,
  },
  grow: { flex: 1 },
  name: { fontSize: 18, fontWeight: '700' },
  pill: {
    fontWeight: '700',
    fontSize: 15,
    paddingHorizontal: 12,
    paddingVertical: 4,
    borderRadius: 999,
    overflow: 'hidden',
  },
  note: { borderRadius: 14, padding: 16, gap: 4 },
  noteTitle: { fontSize: 18, fontWeight: '700' },
  form: { gap: 12 },
  input: { borderWidth: 1, borderRadius: 10, padding: 12, fontSize: 16 },
  button: { borderRadius: 12, paddingVertical: 14, alignItems: 'center' },
});
