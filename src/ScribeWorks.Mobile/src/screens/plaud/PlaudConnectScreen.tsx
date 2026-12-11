/* eslint-disable scribeworks/no-raw-pressable, scribeworks/no-raw-font-size -- SCR-1133: removed when this file is brought into line */
import { useRouter } from 'expo-router';
import { type ReactNode, useEffect, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import type { DiscoveredDevice } from '../../core/sources/DeviceSource';
import { requestBluetoothAccess } from '../../plaud/ble/bluetoothAccess';
import {
  PlaudBadLoginError,
  PlaudNetworkError,
  PlaudSerialNotOnAccountError,
} from '../../plaud/unlock/plaudErrors';
import { useServices } from '../../services/ServicesProvider';
import { fonts, Icon, useTheme } from '../../theme';
import { screenTestIds } from '../screenTestIds';

const unsupportedProtocol = 30;
const railWidth = 28;

type StepState = 'done' | 'current' | 'later';

// One step of the stepper: a circle on a vertical rail, then the heading and body indented past it.
function Step(props: {
  n: number;
  title: string;
  state: StepState;
  last?: boolean;
  testID?: string;
  children?: ReactNode;
}) {
  const { colors } = useTheme();
  const { n, title, state, last, testID, children } = props;
  const circle =
    state === 'done'
      ? { backgroundColor: colors.ok, borderColor: colors.ok }
      : {
          backgroundColor: 'transparent',
          borderColor: state === 'current' ? colors.ink : colors.edgeStrong,
        };
  return (
    <View style={styles.step} testID={testID}>
      <View style={styles.rail}>
        <View style={[styles.circle, circle]} testID={`${testID ?? 'step'}-circle-${state}`}>
          {state === 'done' ? (
            <Icon name="check" color={colors.signalInk} size={16} />
          ) : (
            <Text
              style={[
                styles.circleNumber,
                { color: state === 'current' ? colors.ink : colors.inkMuted },
              ]}
            >
              {n}
            </Text>
          )}
        </View>
        {last ? null : <View style={[styles.line, { backgroundColor: colors.edgeStrong }]} />}
      </View>
      <View style={styles.stepBody}>
        <Text style={[styles.heading, { color: state === 'later' ? colors.inkMuted : colors.ink }]}>
          {title}
        </Text>
        {children}
      </View>
    </View>
  );
}

function lastFour(serial: string): string {
  return serial.slice(-4);
}

function deviceDetail(device: DiscoveredDevice): string | null {
  const parts = [
    device.serial ? `SN \u2022\u2022\u2022\u2022${lastFour(device.serial)}` : null,
    device.firmware ? `fw ${device.firmware}` : null,
  ].filter((part): part is string => part !== null);
  if (parts.length > 0) return parts.join(' \u00b7 ');
  return device.protocolVersion === undefined ? null : `Protocol ${device.protocolVersion}`;
}

function unlockError(error: unknown): string {
  if (error instanceof PlaudBadLoginError)
    return 'The recorder account rejected that email or password.';
  if (error instanceof PlaudSerialNotOnAccountError) {
    return "This recorder isn't on that account.";
  }
  if (error instanceof PlaudNetworkError)
    return "Couldn't reach the recorder's account service. Check your connection.";
  return "Couldn't unlock the device.";
}

// P7: scan, pick the device, check its protocol, unlock once with the recorder account login, and see it listed.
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

  const text = { color: colors.inkMuted, fontSize: 16, lineHeight: 24, fontFamily: fonts.regular };
  const pickedStep: StepState = picked ? 'done' : 'current';

  return (
    <ScrollView
      style={{ backgroundColor: colors.ground }}
      contentContainerStyle={styles.content}
      testID={screenTestIds.plaudConnect}
    >
      <Step n={1} title="Find it" state={pickedStep} last={!picked} testID="step-find">
        {bluetoothMessage ? (
          <Text
            accessibilityRole="alert"
            style={{
              color: colors.danger,
              fontSize: 16,
              lineHeight: 24,
              fontFamily: fonts.regular,
            }}
          >
            {bluetoothMessage}
          </Text>
        ) : null}
        {found.length === 0 && !bluetoothMessage ? (
          <Text style={text}>
            {scanning
              ? 'Looking for a recorder nearby\u2026'
              : 'No recorder found. Wake it and try again.'}
          </Text>
        ) : null}
        {found.map((device) => {
          const isConnected = deviceSources.get(device.id)?.unlocked === true;
          const detail = deviceDetail(device);
          return (
            <Pressable
              key={device.id}
              accessibilityRole="button"
              accessibilityState={{ selected: device.id === pickedId }}
              testID={`found-${device.id}`}
              onPress={() => pick(device)}
              style={[styles.card, { backgroundColor: colors.panel, borderColor: colors.edge }]}
            >
              <View style={styles.grow}>
                <Text style={[styles.name, { color: colors.ink }]}>{device.name}</Text>
                {detail === null ? null : (
                  <Text style={{ color: colors.inkMuted, fontFamily: fonts.regular }}>
                    {detail}
                  </Text>
                )}
              </View>
              <Text style={[styles.pill, { color: colors.ok, backgroundColor: colors.okSoft }]}>
                {isConnected ? 'Connected' : 'Found'}
              </Text>
            </Pressable>
          );
        })}
      </Step>

      {picked ? (
        <Step
          n={2}
          title="Check it can work offline"
          state={unsupported ? 'current' : 'done'}
          last={unsupported}
          testID="step-check"
        >
          {unsupported ? (
            <View style={[styles.note, { backgroundColor: colors.waitSoft }]}>
              <Text style={[styles.noteTitle, { color: colors.wait }]}>
                This firmware isn&apos;t supported yet
              </Text>
              <Text
                style={{
                  color: colors.wait,
                  fontSize: 16,
                  lineHeight: 24,
                  fontFamily: fonts.regular,
                }}
              >
                Protocol {picked.protocolVersion} needs the Plaud cloud. Try again after an update
                to ScribeWorks.
              </Text>
            </View>
          ) : (
            <View style={[styles.note, { backgroundColor: colors.okSoft }]}>
              <View style={styles.noteHead}>
                <Icon name="check" color={colors.ok} size={18} />
                <Text style={[styles.noteTitle, { color: colors.ok }]}>
                  {`Protocol ${picked.protocolVersion ?? '?'}: supported`}
                </Text>
              </View>
              <Text
                style={{
                  color: colors.ok,
                  fontSize: 16,
                  lineHeight: 24,
                  fontFamily: fonts.regular,
                }}
              >
                After unlocking, ScribeWorks talks to the device directly. No cloud service.
              </Text>
            </View>
          )}
        </Step>
      ) : null}

      {picked && !unsupported && !connected ? (
        <Step n={3} title="Unlock, once" state="current" testID="step-unlock">
          <Text style={text}>
            The device only shares recordings with a key tied to the account the recorder&apos;s own
            app uses. Sign in to that account once to get the key. ScribeWorks stores the key on
            this phone and never contacts the account again.
          </Text>
          {asking ? (
            <View style={styles.form}>
              <TextInput
                accessibilityLabel="Recorder account email"
                autoCapitalize="none"
                autoCorrect={false}
                keyboardType="email-address"
                placeholder="Recorder account email"
                placeholderTextColor={colors.inkFaint}
                value={email}
                onChangeText={setEmail}
                style={[styles.input, { color: colors.ink, borderColor: colors.edgeStrong }]}
              />
              <TextInput
                accessibilityLabel="Recorder account password"
                autoCapitalize="none"
                autoCorrect={false}
                secureTextEntry
                placeholder="Recorder account password"
                placeholderTextColor={colors.inkFaint}
                value={password}
                onChangeText={setPassword}
                style={[styles.input, { color: colors.ink, borderColor: colors.edgeStrong }]}
              />
              {error ? (
                <Text
                  accessibilityRole="alert"
                  style={{ color: colors.danger, fontSize: 16, fontFamily: fonts.regular }}
                >
                  {error}
                </Text>
              ) : null}
              <Pressable
                accessibilityRole="button"
                disabled={busy || email.trim() === '' || password === ''}
                onPress={() => void unlock()}
                style={[styles.button, { backgroundColor: colors.signal, opacity: busy ? 0.6 : 1 }]}
              >
                <Text style={[styles.buttonText, { color: colors.signalInk }]}>
                  {busy ? 'Unlocking\u2026' : 'Unlock'}
                </Text>
              </Pressable>
            </View>
          ) : (
            <Pressable
              accessibilityRole="button"
              onPress={() => setAsking(true)}
              style={[styles.button, { backgroundColor: colors.signal }]}
            >
              <Text style={[styles.buttonText, { color: colors.signalInk }]}>
                Sign in to the recorder account to unlock
              </Text>
            </Pressable>
          )}
          <Text style={{ color: colors.inkMuted, fontFamily: fonts.regular }}>
            Your recorder account password goes to that account&apos;s service only and isn&apos;t
            stored.
          </Text>
        </Step>
      ) : null}

      {picked && !unsupported ? (
        <Step
          n={4}
          title="Copy recordings"
          state={connected ? 'current' : 'later'}
          last
          testID="step-copy"
        >
          {connected ? (
            <>
              <Text style={text}>
                {picked.name} is connected. New recordings are copied after that.
              </Text>
              <Pressable
                accessibilityRole="button"
                onPress={() => router.push(`/plaud/${picked.id}`)}
                style={[styles.button, { backgroundColor: colors.signal }]}
              >
                <Text style={[styles.buttonText, { color: colors.signalInk }]}>
                  Open {picked.name}
                </Text>
              </Pressable>
            </>
          ) : (
            <Text style={text}>Pick what to copy. New recordings are copied after that.</Text>
          )}
        </Step>
      ) : null}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  content: { padding: 20, gap: 0 },
  step: { flexDirection: 'row', gap: 12 },
  rail: { width: railWidth, alignItems: 'center' },
  circle: {
    width: railWidth,
    height: railWidth,
    borderRadius: railWidth / 2,
    borderWidth: 1.5,
    alignItems: 'center',
    justifyContent: 'center',
  },
  circleNumber: { fontSize: 14, fontFamily: fonts.bold },
  line: { flex: 1, width: 2, marginVertical: 4 },
  stepBody: { flex: 1, gap: 12, paddingBottom: 24 },
  heading: { fontSize: 20, fontFamily: fonts.bold, lineHeight: 28 },
  card: {
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1,
    borderRadius: 14,
    padding: 16,
  },
  grow: { flex: 1 },
  name: { fontSize: 18, fontFamily: fonts.bold },
  pill: {
    fontFamily: fonts.bold,
    fontSize: 15,
    paddingHorizontal: 12,
    paddingVertical: 4,
    borderRadius: 999,
    overflow: 'hidden',
  },
  note: { borderRadius: 14, padding: 16, gap: 4 },
  noteHead: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  noteTitle: { fontSize: 18, fontFamily: fonts.bold },
  form: { gap: 12 },
  input: { borderWidth: 1, borderRadius: 10, padding: 12, fontSize: 16, fontFamily: fonts.regular },
  button: { borderRadius: 16, paddingVertical: 14, alignItems: 'center' },
  buttonText: { fontSize: 18, fontFamily: fonts.regular },
});
