import { useRouter } from 'expo-router';
import { type ReactNode, useEffect, useRef, useState } from 'react';
import { ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import type { DiscoveredDevice } from '../../core/sources/DeviceSource';
import { requestBluetoothAccess } from '../../plaud/ble/bluetoothAccess';
import {
  PlaudBadLoginError,
  PlaudNetworkError,
  PlaudSerialNotOnAccountError,
} from '../../plaud/unlock/plaudErrors';
import { useServices } from '../../services/ServicesProvider';
import {
  Button,
  chromeText,
  fonts,
  Icon,
  ListRow,
  radius,
  size,
  space,
  type,
  useTheme,
} from '../../theme';
import { screenTestIds } from '../screenTestIds';

const unsupportedProtocol = 30;
const railWidth = 24;
const LOOKING = 'Looking for a recorder nearby\u2026';
const NONE_FOUND = 'No recorder found. Wake it and try again.';

type StepState = 'done' | 'current' | 'later';

// One step of the stepper (P7c): a marker (a check once done, else its number) beside the heading and body, with a
// hairline between steps.
function Step(props: {
  n: number;
  title: string;
  state: StepState;
  first?: boolean;
  testID?: string;
  children?: ReactNode;
}) {
  const { colors } = useTheme();
  const { n, title, state, first, testID, children } = props;
  return (
    <View
      style={[styles.step, first ? null : { borderTopColor: colors.edge, borderTopWidth: 1 }]}
      testID={testID}
    >
      <View style={styles.rail} testID={`${testID ?? 'step'}-circle-${state}`}>
        {state === 'done' ? (
          <Icon name="check" color={colors.ok} size={20} />
        ) : (
          <Text
            {...chromeText}
            style={[type.body, { color: state === 'current' ? colors.ink : colors.inkMuted }]}
          >
            {n}
          </Text>
        )}
      </View>
      <View style={styles.stepBody}>
        <Text
          {...chromeText}
          style={[
            type.body,
            { fontFamily: fonts.bold, color: state === 'later' ? colors.inkMuted : colors.ink },
          ]}
        >
          {title}
        </Text>
        {children}
      </View>
    </View>
  );
}

// Connected or Found, on the device row.
function DevicePill({ connected }: { connected: boolean }) {
  const { colors } = useTheme();
  return (
    <Text
      {...chromeText}
      style={[type.caption, styles.pill, { color: colors.ok, backgroundColor: colors.okSoft }]}
    >
      {connected ? 'Connected' : 'Found'}
    </Text>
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
  // A second tap lands before the busy state renders; the ref refuses it.
  const unlocking = useRef(false);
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
    if (!picked || unlocking.current) return;
    unlocking.current = true;
    setBusy(true);
    setError(null);
    try {
      await deviceSources.add(picked).unlock({ email: email.trim(), password });
      setPassword('');
      setAsking(false);
    } catch (e) {
      setError(unlockError(e));
    } finally {
      unlocking.current = false;
      setBusy(false);
    }
  };

  const text = [type.small, { color: colors.inkMuted }];
  const pickedStep: StepState = picked ? 'done' : 'current';

  return (
    <ScrollView
      style={{ backgroundColor: colors.ground }}
      contentContainerStyle={styles.content}
      testID={screenTestIds.plaudConnect}
    >
      <Step n={1} title="Find it" state={pickedStep} first testID="step-find">
        {bluetoothMessage ? (
          <Text accessibilityRole="alert" style={[type.body, { color: colors.danger }]}>
            {bluetoothMessage}
          </Text>
        ) : null}
        {found.length === 0 && !bluetoothMessage ? (
          <View>
            {/* Both lines are laid out, one hidden, so the step keeps the room of the longer one. */}
            <View
              style={styles.sizers}
              accessibilityElementsHidden
              importantForAccessibility="no-hide-descendants"
            >
              <Text style={[text, styles.sizer]}>{LOOKING}</Text>
              <Text style={[text, styles.sizer]}>{NONE_FOUND}</Text>
            </View>
            <Text testID="step-find-status" style={[text, styles.shown]}>
              {scanning ? LOOKING : NONE_FOUND}
            </Text>
          </View>
        ) : null}
        {found.map((device) => (
          <View
            key={device.id}
            style={[styles.card, { backgroundColor: colors.panel, borderColor: colors.edge }]}
          >
            <ListRow
              testID={`found-${device.id}`}
              icon="device"
              title={device.name}
              detail={deviceDetail(device) ?? undefined}
              lines={2}
              onPress={() => pick(device)}
              right={<DevicePill connected={deviceSources.get(device.id)?.unlocked === true} />}
            />
          </View>
        ))}
      </Step>

      {picked ? (
        <Step
          n={2}
          title="Check it can work offline"
          state={unsupported ? 'current' : 'done'}
          testID="step-check"
        >
          {unsupported ? (
            <View style={[styles.note, { backgroundColor: colors.waitSoft }]}>
              <Text style={[type.body, { fontFamily: fonts.bold, color: colors.wait }]}>
                This firmware isn&apos;t supported yet
              </Text>
              <Text style={[type.body, { color: colors.wait }]}>
                Protocol {picked.protocolVersion} needs the recorder&apos;s cloud service. Try again
                after an update to ScribeWorks.
              </Text>
            </View>
          ) : (
            <View style={[styles.note, { backgroundColor: colors.okSoft }]}>
              <View style={styles.noteHead}>
                <Icon name="check" color={colors.ok} size={18} />
                <Text style={[type.body, { fontFamily: fonts.bold, color: colors.ok }]}>
                  {`Protocol ${picked.protocolVersion ?? '?'}: supported`}
                </Text>
              </View>
              <Text style={[type.body, { color: colors.ok }]}>
                After unlocking, ScribeWorks talks to the device directly. No cloud service.
              </Text>
            </View>
          )}
        </Step>
      ) : null}

      {picked && !unsupported && !connected ? (
        <Step n={3} title="Unlock, once" state="current" testID="step-unlock">
          <Text style={text}>
            The device shares recordings only with a key tied to the recorder app&apos;s account.
            Sign in to it once; the key stays on this phone.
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
                style={[
                  type.body,
                  styles.input,
                  { color: colors.ink, borderColor: colors.edgeStrong },
                ]}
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
                style={[
                  type.body,
                  styles.input,
                  { color: colors.ink, borderColor: colors.edgeStrong },
                ]}
              />
              {error ? (
                <Text accessibilityRole="alert" style={[type.body, { color: colors.danger }]}>
                  {error}
                </Text>
              ) : null}
            </View>
          ) : null}
          <Button
            variant="primary"
            label="Sign in to unlock"
            busyLabel={'Unlocking\u2026'}
            busy={busy}
            disabled={asking && (email.trim() === '' || password === '')}
            onPress={() => (asking ? void unlock() : setAsking(true))}
          />
          <Text style={[type.meta, { color: colors.inkFaint }]}>
            The password goes to that account&apos;s service only and isn&apos;t stored.
          </Text>
        </Step>
      ) : null}

      {picked && !unsupported ? (
        <Step
          n={4}
          title="Copy recordings"
          state={connected ? 'current' : 'later'}
          testID="step-copy"
        >
          {connected ? (
            <>
              <Text style={text}>
                {picked.name} is connected. New recordings are copied after that.
              </Text>
              <Button
                variant="primary"
                label={`Open ${picked.name}`}
                onPress={() => router.push(`/plaud/${picked.id}`)}
              />
            </>
          ) : (
            <Text style={text}>Pick what to copy. New recordings copy after that.</Text>
          )}
        </Step>
      ) : null}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  content: { paddingHorizontal: space.edge, paddingBottom: space.xl },
  step: { flexDirection: 'row', gap: space.m, paddingVertical: space.l },
  rail: { width: railWidth, alignItems: 'center', paddingTop: space.xs },
  stepBody: { flex: 1, gap: space.s },
  card: { borderWidth: 1, borderRadius: radius.card, overflow: 'hidden' },
  pill: {
    paddingHorizontal: space.s,
    paddingVertical: space.xs / 2,
    borderRadius: radius.pill,
    overflow: 'hidden',
  },
  sizers: { flexDirection: 'row', overflow: 'hidden' },
  sizer: { width: '100%', flexShrink: 0, opacity: 0 },
  shown: { position: 'absolute', left: 0, right: 0, top: 0 },
  note: { borderRadius: radius.card, padding: space.m, gap: space.xs },
  noteHead: { flexDirection: 'row', alignItems: 'center', gap: space.s },
  form: { gap: space.s },
  input: {
    borderWidth: 1,
    borderRadius: radius.control,
    paddingHorizontal: space.m,
    height: size.button,
  },
});
