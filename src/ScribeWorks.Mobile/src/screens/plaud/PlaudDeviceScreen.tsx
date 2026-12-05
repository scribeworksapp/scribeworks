import { useLocalSearchParams, useRouter } from 'expo-router';
import { useEffect, useState } from 'react';
import { Alert, Pressable, ScrollView, StyleSheet, Switch, Text, View } from 'react-native';
import type { NearbyDevice } from '../../core/devices/NearbyDevicesStore';
import type { DeviceInfo, DeviceRecordingItem } from '../../core/sources/DeviceSource';
import { useServices } from '../../services/ServicesProvider';
import { useTheme } from '../../theme';
import { screenTestIds } from '../screenTestIds';
import { durationLabel } from '../home/recordingRows';
import { deviceRowLabel, deviceRowStates, sizeLabel } from './deviceRows';

// P8: one paired Plaud: its state, the two copy switches (D9, D10), what is on it, and Forget.
export function PlaudDeviceScreen() {
  const { colors } = useTheme();
  const router = useRouter();
  const { id } = useLocalSearchParams<{ id: string }>();
  const { deviceSources, nearbyDevices } = useServices();
  const [, rerender] = useState(0);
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
        <Text style={[styles.name, { color: colors.ink }]}>This Plaud isn&apos;t connected</Text>
        <Pressable accessibilityRole="button" onPress={() => router.push('/plaud/connect')}>
          <Text style={{ color: colors.signalText, fontWeight: '700' }}>Connect a Plaud</Text>
        </Pressable>
      </View>
    );
  }

  const settings = source.settings();
  const track = { false: colors.edge, true: colors.ok };
  const battery = nearby?.batteryPct ?? info.batteryPct;
  const states = deviceRowStates(items, nearby?.state === 'copying');
  const newCount = states.filter((s) => s !== 'copied').length;

  const forget = () =>
    Alert.alert('Forget this Plaud?', 'Recordings already copied stay on this phone.', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Forget',
        style: 'destructive',
        onPress: () => {
          void source.forget().then(() => router.back());
        },
      },
    ]);

  return (
    <ScrollView
      style={{ backgroundColor: colors.ground }}
      contentContainerStyle={styles.content}
      testID={screenTestIds.plaudDevice}
    >
      <Text style={[styles.name, { color: colors.ink }]}>{source.name}</Text>
      <View style={styles.facts}>
        {nearby ? (
          <Text style={[styles.pill, { color: colors.ok, backgroundColor: colors.okSoft }]}>
            Nearby
          </Text>
        ) : null}
        {battery === undefined ? null : (
          <Text style={{ color: colors.inkMuted }}>Battery {battery}%</Text>
        )}
        {info.storageUsedPct === undefined ? null : (
          <Text style={{ color: colors.inkMuted }}>Storage {info.storageUsedPct}% used</Text>
        )}
        {info.firmware ? <Text style={{ color: colors.inkMuted }}>fw {info.firmware}</Text> : null}
      </View>

      {unlocked ? null : (
        <Pressable accessibilityRole="button" onPress={() => router.push('/plaud/connect')}>
          <Text style={{ color: colors.signalText, fontWeight: '700' }}>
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
            onValueChange={(value) => void source.setSettings({ backgroundCopy: value })}
          />
        </View>
        <View style={[styles.row, styles.last]}>
          <View style={styles.grow}>
            <Text style={[styles.title, { color: colors.ink }]}>Delete from device after copy</Text>
            <Text style={{ color: colors.inkMuted }}>Leave off if you also use the Plaud app</Text>
          </View>
          <Switch
            accessibilityLabel="Delete from device after copy"
            value={settings.deleteAfterCopy}
            trackColor={track}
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
                        fontWeight: pending ? '700' : '400',
                        fontSize: 18,
                      }}
                    >
                      {deviceRowLabel(item.recordedAt)}
                    </Text>
                    <Text style={{ color: colors.inkMuted }}>
                      {durationLabel(item.durationMs)}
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
                  <Text
                    style={[
                      styles.pill,
                      state === 'copying'
                        ? { color: colors.info, backgroundColor: colors.infoSoft }
                        : state === 'next'
                          ? { color: colors.wait, backgroundColor: colors.waitSoft }
                          : {
                              color: colors.inkMuted,
                              borderColor: colors.edgeStrong,
                              borderWidth: 1,
                            },
                    ]}
                  >
                    {state === 'copying'
                      ? `Copying ${Math.round((nearby?.progress ?? 0) * 100)}%`
                      : state === 'next'
                        ? 'Next'
                        : 'Copied'}
                  </Text>
                </View>
              );
            })}
          </View>
        </>
      ) : null}

      <Pressable accessibilityRole="button" onPress={forget} style={styles.forget}>
        <Text style={{ color: colors.danger, fontWeight: '700', fontSize: 16 }}>Forget</Text>
      </Pressable>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24, gap: 12 },
  content: { padding: 20, gap: 12 },
  name: { fontSize: 24, fontWeight: '700' },
  facts: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 12 },
  pill: {
    fontWeight: '700',
    fontSize: 15,
    paddingHorizontal: 12,
    paddingVertical: 4,
    borderRadius: 999,
    overflow: 'hidden',
  },
  card: { borderWidth: 1, borderRadius: 14, overflow: 'hidden' },
  row: { flexDirection: 'row', alignItems: 'center', padding: 16, gap: 12, borderBottomWidth: 1 },
  last: { borderBottomWidth: 0 },
  grow: { flex: 1 },
  title: { fontWeight: '700', fontSize: 18 },
  section: { fontWeight: '700', fontSize: 14, letterSpacing: 0.8, marginTop: 8 },
  bar: { height: 4, borderRadius: 2, marginTop: 8, overflow: 'hidden' },
  fill: { height: 4 },
  forget: { alignItems: 'center', paddingVertical: 16 },
});
