/* eslint-disable scribeworks/no-raw-pressable, scribeworks/no-raw-font-size -- SCR-1133: removed when this file is brought into line */
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useEffect, useState } from 'react';
import {
  Alert,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  View,
} from 'react-native';
import type { NearbyDevice } from '../../core/devices/NearbyDevicesStore';
import type { DeviceInfo, DeviceRecordingItem } from '../../core/sources/DeviceSource';
import { useServices } from '../../services/ServicesProvider';
import { fonts, Icon, useTheme } from '../../theme';
import { screenTestIds } from '../screenTestIds';
import { deviceClockLabel, deviceRowLabel, deviceRowStates, sizeLabel } from './deviceRows';

// P8: one paired Plaud: its state, the two copy switches (D9, D10), what is on it, and Forget in the ⋯ menu.
export function PlaudDeviceScreen() {
  const { colors, scheme } = useTheme();
  const router = useRouter();
  const { id } = useLocalSearchParams<{ id: string }>();
  const { deviceSources, nearbyDevices } = useServices();
  const [, rerender] = useState(0);
  const [menuOpen, setMenuOpen] = useState(false);
  const [info, setInfo] = useState<DeviceInfo>({});
  const [items, setItems] = useState<DeviceRecordingItem[]>([]);
  const [nearby, setNearby] = useState<NearbyDevice | undefined>(() =>
    nearbyDevices.list().find((d) => d.id === id),
  );
  const source = deviceSources.get(id);

  useEffect(() => {
    const off = deviceSources.subscribe(() => rerender((n) => n + 1));
    const offSource = source?.subscribe(() => rerender((n) => n + 1));
    return () => {
      off();
      offSource?.();
    };
  }, [deviceSources, source]);

  useEffect(() => {
    const read = () => setNearby(nearbyDevices.list().find((d) => d.id === id));
    read();
    return nearbyDevices.subscribe(read);
  }, [nearbyDevices, id]);

  const unlocked = source?.unlocked === true;
  useEffect(() => {
    if (!source || !unlocked) return;
    let live = true;
    // The recorder may be out of range: a failed read leaves the screen as it is.
    void source
      .info()
      .then((i) => live && setInfo(i))
      .catch(() => undefined);
    void source
      .list()
      .then((l) => live && setItems(l))
      .catch(() => undefined);
    return () => {
      live = false;
    };
  }, [source, unlocked]);

  const root = [styles.root, { backgroundColor: colors.ground }];
  if (!source) {
    return (
      <View style={root} testID={screenTestIds.plaudDevice}>
        <Text style={[styles.name, { color: colors.ink }]}>This recorder isn&apos;t connected</Text>
        <Pressable accessibilityRole="button" onPress={() => router.push('/plaud/connect')}>
          <Text style={{ color: colors.signalText, fontFamily: fonts.bold }}>
            Connect a recorder
          </Text>
        </Pressable>
      </View>
    );
  }

  const settings = source.settings();
  const track = { false: colors.edge, true: colors.ok };
  const thumb = (on: boolean) => (on || scheme === 'light' ? '#ffffff' : colors.edgeStrong);
  const battery = nearby?.batteryPct ?? info.batteryPct;
  const states = deviceRowStates(items, nearby?.state === 'copying');
  const newCount = states.filter((s) => s !== 'copied').length;

  const forget = () => {
    setMenuOpen(false);
    Alert.alert('Forget this recorder?', 'Recordings already copied stay on this phone.', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Forget',
        style: 'destructive',
        onPress: () => {
          void source.forget().then(() => router.back());
        },
      },
    ]);
  };

  return (
    <ScrollView
      style={{ backgroundColor: colors.ground }}
      contentContainerStyle={styles.content}
      testID={screenTestIds.plaudDevice}
    >
      <View style={styles.header}>
        <Text style={[styles.name, styles.grow, { color: colors.ink }]}>{source.name}</Text>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="More"
          onPress={() => setMenuOpen((open) => !open)}
          hitSlop={8}
        >
          <Icon name="more" color={colors.ink} size={28} />
        </Pressable>
      </View>
      {menuOpen && (
        <View
          style={[styles.menu, { backgroundColor: colors.panel, borderColor: colors.edge }]}
          testID="plaud-device-menu"
        >
          <Pressable accessibilityRole="button" onPress={forget} style={styles.menuItem}>
            <Text style={{ color: colors.danger, fontFamily: fonts.semibold }}>Forget</Text>
          </Pressable>
        </View>
      )}
      <View style={styles.facts}>
        {nearby ? (
          <Text
            style={[
              styles.pill,
              styles.nearby,
              { color: colors.ok, backgroundColor: colors.okSoft },
            ]}
          >
            Nearby
          </Text>
        ) : null}
        {battery === undefined ? null : (
          <View style={styles.battery}>
            <View style={[styles.batteryBody, { borderColor: colors.inkMuted }]}>
              <View
                style={[
                  styles.batteryFill,
                  { backgroundColor: colors.inkMuted, width: `${Math.min(100, battery)}%` },
                ]}
              />
            </View>
            <View style={[styles.batteryTip, { backgroundColor: colors.inkMuted }]} />
            <Text style={[styles.fact, { color: colors.inkMuted }]}>{battery}%</Text>
          </View>
        )}
        {info.storageUsedPct === undefined ? null : (
          <Text numberOfLines={1} style={[styles.fact, styles.shrink, { color: colors.inkMuted }]}>
            Storage {info.storageUsedPct}% used
          </Text>
        )}
        {info.firmware ? (
          <Text style={[styles.mono, { color: colors.inkMuted }]}>fw {info.firmware}</Text>
        ) : null}
      </View>

      {unlocked ? null : (
        <Pressable accessibilityRole="button" onPress={() => router.push('/plaud/connect')}>
          <Text style={{ color: colors.signalText, fontFamily: fonts.bold }}>
            Locked: unlock it to copy recordings
          </Text>
        </Pressable>
      )}

      <View style={[styles.card, { backgroundColor: colors.panel, borderColor: colors.edge }]}>
        <View style={[styles.row, { borderColor: colors.edge }]}>
          <View style={styles.grow}>
            <Text style={[styles.title, { color: colors.ink }]}>Copy in the background</Text>
            <Text style={{ color: colors.inkMuted }}>
              Whenever it&apos;s in range, even with the app closed
            </Text>
          </View>
          <Switch
            accessibilityLabel="Copy in the background"
            value={settings.backgroundCopy}
            trackColor={track}
            thumbColor={thumb(settings.backgroundCopy)}
            onValueChange={(value) => void source.setSettings({ backgroundCopy: value })}
          />
        </View>
        <View style={[styles.row, styles.last]}>
          <View style={styles.grow}>
            <Text style={[styles.title, { color: colors.ink }]}>Delete from device after copy</Text>
            <Text style={{ color: colors.inkMuted }}>
              Leave off if you also use the recorder&apos;s own app
            </Text>
          </View>
          <Switch
            accessibilityLabel="Delete from device after copy"
            value={settings.deleteAfterCopy}
            trackColor={track}
            thumbColor={thumb(settings.deleteAfterCopy)}
            onValueChange={(value) => void source.setSettings({ deleteAfterCopy: value })}
          />
        </View>
      </View>

      {items.length > 0 ? (
        <>
          <Text style={[styles.section, { color: colors.inkMuted }]}>
            ON THE DEVICE · {newCount} NEW
          </Text>
          <View style={[styles.card, { backgroundColor: colors.panel, borderColor: colors.edge }]}>
            {items.map((item, i) => {
              const state = states[i];
              const pending = state !== 'copied';
              return (
                <View
                  key={item.externalId}
                  style={[
                    styles.row,
                    { borderColor: colors.edge },
                    pending ? { backgroundColor: colors.signalSoft } : null,
                    i === items.length - 1 ? styles.last : null,
                  ]}
                >
                  <View style={styles.grow}>
                    <Text
                      style={{
                        color: pending ? colors.ink : colors.inkMuted,
                        fontFamily: pending ? fonts.bold : fonts.regular,
                        fontSize: 18,
                      }}
                    >
                      {deviceRowLabel(item.recordedAt)}
                    </Text>
                    <Text style={{ color: colors.inkMuted }}>
                      {deviceClockLabel(item.durationMs)}
                      {pending ? ` · ${sizeLabel(item.sizeBytes)}` : ''}
                    </Text>
                    {state === 'copying' ? (
                      <View style={[styles.bar, { backgroundColor: colors.edge }]}>
                        <View
                          style={[
                            styles.fill,
                            {
                              backgroundColor: colors.info,
                              width: `${Math.round((nearby?.progress ?? 0) * 100)}%`,
                            },
                          ]}
                        />
                      </View>
                    ) : null}
                  </View>
                  {state === 'copied' ? (
                    <View
                      style={[styles.copied, { borderColor: colors.edgeStrong }]}
                      testID="copied-pill"
                    >
                      <Icon name="check" color={colors.inkMuted} size={16} />
                      <Text style={[styles.pillText, { color: colors.inkMuted }]}>Copied</Text>
                    </View>
                  ) : (
                    <Text
                      style={[
                        styles.pill,
                        state === 'copying'
                          ? { color: colors.info, backgroundColor: colors.infoSoft }
                          : { color: colors.wait, backgroundColor: colors.waitSoft },
                      ]}
                    >
                      {state === 'copying'
                        ? `Copying ${Math.round((nearby?.progress ?? 0) * 100)}%`
                        : 'Next'}
                    </Text>
                  )}
                </View>
              );
            })}
          </View>
        </>
      ) : null}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24, gap: 12 },
  content: { padding: 20, gap: 12 },
  name: { fontSize: 24, fontFamily: fonts.bold },
  facts: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  fact: { fontFamily: fonts.regular, fontSize: 12 },
  mono: {
    fontFamily: Platform.select({ ios: 'Menlo', default: 'monospace' }),
    fontSize: 12,
    flexShrink: 0,
  },
  battery: { flexDirection: 'row', alignItems: 'center', gap: 4, flexShrink: 0 },
  batteryBody: {
    width: 22,
    height: 11,
    borderWidth: 1.5,
    borderRadius: 3,
    padding: 1,
    justifyContent: 'center',
  },
  batteryFill: { height: '100%', borderRadius: 1 },
  batteryTip: { width: 2, height: 5, borderRadius: 1, marginLeft: -3 },
  copied: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    borderWidth: 1,
    borderRadius: 999,
    paddingHorizontal: 12,
    paddingVertical: 4,
  },
  nearby: { flexShrink: 0, fontSize: 13, paddingHorizontal: 8 },
  shrink: { flexShrink: 1 },
  pillText: { fontFamily: fonts.bold, fontSize: 15 },
  pill: {
    fontFamily: fonts.bold,
    fontSize: 15,
    paddingHorizontal: 12,
    paddingVertical: 4,
    borderRadius: 999,
    overflow: 'hidden',
  },
  card: { borderWidth: 1, borderRadius: 20, overflow: 'hidden' },
  row: { flexDirection: 'row', alignItems: 'center', padding: 20, gap: 12, borderBottomWidth: 1 },
  last: { borderBottomWidth: 0 },
  grow: { flex: 1 },
  title: { fontFamily: fonts.bold, fontSize: 18 },
  section: { fontFamily: fonts.bold, fontSize: 14, letterSpacing: 0.8, marginTop: 8 },
  bar: { height: 4, borderRadius: 2, marginTop: 8, overflow: 'hidden' },
  fill: { height: 4 },
  header: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  menu: { borderWidth: 1, borderRadius: 12, overflow: 'hidden' },
  menuItem: { padding: 14 },
});
