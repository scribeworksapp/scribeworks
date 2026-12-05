import { useRouter } from 'expo-router';
import { useEffect, useState } from 'react';
import { FlatList, Pressable, StyleSheet, Text, View } from 'react-native';
import type { NearbyDevice } from '../../core/devices/NearbyDevicesStore';
import {
  checkBluetoothAccess,
  onBluetoothGranted,
  requestBluetoothAccess,
} from '../../plaud/ble/bluetoothAccess';
import type { LocalRecording } from '../../core/recordings/types';
import type { SourceKind } from '../../core/sources/types';
import { useServices } from '../../services/ServicesProvider';
import { useTheme } from '../../theme';
import { StatePill } from '../../theme/StatePill';
import { screenTestIds } from '../screenTestIds';
import { rowMeta, sourceChips } from './recordingRows';

// P2: every recording from every source in one list, with source chips and a device card while one is nearby (D8).
export function RecordingsScreen() {
  const { colors } = useTheme();
  const router = useRouter();
  const { repo, nearbyDevices, deviceSources } = useServices();
  const [all, setAll] = useState<LocalRecording[]>([]);
  const [filter, setFilter] = useState<SourceKind | null>(null);
  const [devices, setDevices] = useState<NearbyDevice[]>(() => nearbyDevices.list());

  useEffect(() => {
    let live = true;
    const load = () =>
      void repo.list().then((rows) => {
        if (live) setAll(rows);
      });
    load();
    const off = repo.subscribe(load);
    return () => {
      live = false;
      off();
    };
  }, [repo]);

  useEffect(() => {
    setDevices(nearbyDevices.list());
    return nearbyDevices.subscribe(() => setDevices(nearbyDevices.list()));
  }, [nearbyDevices]);

  // A paired recorder can only be found once Bluetooth is allowed; the card asks, and says so if the answer is no.
  const [paired, setPaired] = useState(() => deviceSources.list().length > 0);
  const [bluetoothAllowed, setBluetoothAllowed] = useState(true);
  const [bluetoothMessage, setBluetoothMessage] = useState<string | null>(null);

  useEffect(() => {
    setPaired(deviceSources.list().length > 0);
    return deviceSources.subscribe(() => setPaired(deviceSources.list().length > 0));
  }, [deviceSources]);

  useEffect(() => {
    // Checking builds the radio on iOS, which shows its prompt: wait until a recorder is paired.
    if (!paired) return;
    let live = true;
    void checkBluetoothAccess()
      .then((access) => live && setBluetoothAllowed(access.granted))
      .catch(() => undefined);
    const off = onBluetoothGranted(() => setBluetoothAllowed(true));
    return () => {
      live = false;
      off();
    };
  }, [paired]);

  const allowBluetooth = () =>
    void requestBluetoothAccess()
      .then((access) => setBluetoothMessage(access.granted ? null : access.message))
      .catch(() => undefined);

  const chips = sourceChips(all);
  const rows = filter ? all.filter((r) => r.sourceKind === filter) : all;

  return (
    <View
      style={[styles.root, { backgroundColor: colors.ground }]}
      testID={screenTestIds.recordings}
    >
      <Text style={[styles.heading, { color: colors.ink }]}>Recordings</Text>
      {all.length > 0 && (
        <View style={styles.chips}>
          <Chip
            label={`All ${all.length}`}
            active={filter === null}
            onPress={() => setFilter(null)}
          />
          {chips.map((chip) => (
            <Chip
              key={chip.kind}
              label={`${chip.name} ${chip.count}`}
              active={filter === chip.kind}
              onPress={() => setFilter(chip.kind)}
            />
          ))}
        </View>
      )}
      {paired && !bluetoothAllowed ? (
        <Pressable
          testID="bluetooth-card"
          accessibilityRole="button"
          onPress={allowBluetooth}
          style={[styles.card, { backgroundColor: colors.panel, borderColor: colors.edge }]}
        >
          <Text style={[styles.title, { color: colors.ink }]}>
            Allow Bluetooth to find your Plaud
          </Text>
          <Text style={{ color: bluetoothMessage ? colors.danger : colors.inkMuted }}>
            {bluetoothMessage ?? 'Tap to allow it. New recordings copy when it is nearby.'}
          </Text>
        </Pressable>
      ) : null}
      {devices.map((device) => (
        <Pressable
          key={device.id}
          testID={`device-card-${device.id}`}
          accessibilityRole="button"
          onPress={() => router.push(`/plaud/${device.id}`)}
          style={[styles.card, { backgroundColor: colors.panel, borderColor: colors.edge }]}
        >
          <Text style={[styles.title, { color: colors.ink }]}>{device.name} nearby</Text>
          <Text style={{ color: colors.inkMuted }}>
            {device.state === 'copying'
              ? `Copying · ${Math.round(device.progress * 100)}%`
              : `${device.newCount} new recordings`}
            {device.batteryPct === undefined ? '' : ` · battery ${device.batteryPct}%`}
          </Text>
        </Pressable>
      ))}
      {all.length === 0 ? (
        <View style={styles.empty} testID="home-empty">
          <Text style={[styles.title, { color: colors.ink }]}>No recordings yet</Text>
          <Text style={{ color: colors.inkMuted }}>
            Tap Record to capture one, or add audio from Sources.
          </Text>
          <Pressable accessibilityRole="button" onPress={() => router.push('/sources')}>
            <Text style={{ color: colors.signalText, fontWeight: '700' }}>Open Sources</Text>
          </Pressable>
        </View>
      ) : (
        <FlatList
          data={rows}
          keyExtractor={(r) => r.id}
          renderItem={({ item }) => (
            <Pressable
              testID={`recording-row-${item.id}`}
              accessibilityRole="button"
              onPress={() => router.push(`/recording/${item.id}`)}
              style={[styles.row, { borderColor: colors.edge, backgroundColor: colors.panel }]}
            >
              <View style={styles.rowTop}>
                <Text
                  style={[styles.title, styles.rowTitle, { color: colors.ink }]}
                  numberOfLines={1}
                >
                  {item.title}
                </Text>
                <StatePill stage={item.stage} progress={item.progress} />
              </View>
              <Text style={{ color: colors.inkMuted }}>{rowMeta(item)}</Text>
              {item.stage === 'failed' && item.error && (
                <Text style={{ color: colors.danger }}>{item.error.message}</Text>
              )}
            </Pressable>
          )}
        />
      )}
      <View style={styles.actions}>
        <Pressable
          accessibilityRole="button"
          onPress={() => router.push('/sources')}
          style={[styles.import, { backgroundColor: colors.panel, borderColor: colors.edgeStrong }]}
        >
          <Text style={{ color: colors.ink, fontWeight: '700' }}>Import</Text>
        </Pressable>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Record"
          onPress={() => router.push('/record')}
          style={[styles.record, { backgroundColor: colors.signal }]}
        >
          <View style={[styles.dot, { backgroundColor: colors.signalInk }]} />
        </Pressable>
      </View>
    </View>
  );
}

function Chip({ label, active, onPress }: { label: string; active: boolean; onPress: () => void }) {
  const { colors } = useTheme();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ selected: active }}
      onPress={onPress}
      style={[
        styles.chip,
        { borderColor: colors.edgeStrong, backgroundColor: active ? colors.ink : 'transparent' },
      ]}
    >
      <Text style={{ color: active ? colors.ground : colors.inkMuted, fontWeight: '700' }}>
        {label}
      </Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, padding: 16, gap: 12 },
  heading: { fontSize: 30, fontWeight: '800' },
  chips: { flexDirection: 'row', gap: 8, flexWrap: 'wrap' },
  chip: { borderWidth: 1, borderRadius: 999, paddingHorizontal: 14, paddingVertical: 8 },
  card: { borderWidth: 1, borderRadius: 12, padding: 14, gap: 4 },
  title: { fontSize: 17, fontWeight: '700' },
  empty: { flex: 1, justifyContent: 'center', alignItems: 'center', gap: 8 },
  row: { borderBottomWidth: 1, padding: 14, gap: 4 },
  rowTop: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  rowTitle: { flex: 1 },
  actions: {
    position: 'absolute',
    right: 16,
    bottom: 16,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  import: { borderWidth: 1, borderRadius: 999, paddingHorizontal: 18, paddingVertical: 12 },
  record: {
    width: 64,
    height: 64,
    borderRadius: 32,
    alignItems: 'center',
    justifyContent: 'center',
  },
  dot: { width: 22, height: 22, borderRadius: 11 },
});
