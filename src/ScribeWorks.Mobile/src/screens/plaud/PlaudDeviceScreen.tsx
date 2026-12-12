import { Stack, useLocalSearchParams, useRouter } from 'expo-router';
import { useEffect, useState } from 'react';
import { Alert, ScrollView, StyleSheet, Text, View } from 'react-native';
import type { NearbyDevice } from '../../core/devices/NearbyDevicesStore';
import type { DeviceInfo, DeviceRecordingItem } from '../../core/sources/DeviceSource';
import { useServices } from '../../services/ServicesProvider';
import {
  BottomSheet,
  Button,
  chromeText,
  IconButton,
  ListRow,
  mono,
  ProgressBar,
  radius,
  SectionHeader,
  SettingsRow,
  SheetRow,
  space,
  StatePill,
  Toggle,
  type,
  useTheme,
  useToast,
} from '../../theme';
import type { ThemeColors } from '../../theme';
import { screenTestIds } from '../screenTestIds';
import {
  deviceClockLabel,
  deviceRowLabel,
  deviceRowStates,
  type DeviceRowState,
  sizeLabel,
} from './deviceRows';

// One word on a tinted pill (Nearby, Copying 33%, Next), or an outlined one once copied.
function Pill(props: { text: string; tone: 'ok' | 'info' | 'wait'; testID?: string }) {
  const { colors } = useTheme();
  const palette: Record<typeof props.tone, { fg: string; bg: string }> = {
    ok: { fg: colors.ok, bg: colors.okSoft },
    info: { fg: colors.info, bg: colors.infoSoft },
    wait: { fg: colors.wait, bg: colors.waitSoft },
  };
  const { fg, bg } = palette[props.tone];
  return (
    <Text
      {...chromeText}
      testID={props.testID}
      style={[type.caption, styles.pill, { color: fg, backgroundColor: bg }]}
    >
      {props.text}
    </Text>
  );
}

function CopiedPill({ colors }: { colors: ThemeColors }) {
  return (
    <View
      style={[styles.pill, styles.copied, { borderColor: colors.edgeStrong }]}
      testID="copied-pill"
    >
      <Text {...chromeText} style={[type.caption, { color: colors.inkMuted }]}>
        {'✓ Copied'}
      </Text>
    </View>
  );
}

// P8: one paired recorder: its state, the two copy switches (D9, D10), what is on it, and Forget in the ⋯ sheet.
export function PlaudDeviceScreen() {
  const { colors } = useTheme();
  const router = useRouter();
  const toast = useToast();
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

  if (!source) {
    return (
      <View
        style={[styles.missing, { backgroundColor: colors.ground }]}
        testID={screenTestIds.plaudDevice}
      >
        <Text style={[type.title, { color: colors.ink }]}>This recorder isn&apos;t connected</Text>
        <Button
          variant="primary"
          label="Connect a recorder"
          onPress={() => router.push('/plaud/connect')}
        />
      </View>
    );
  }

  const settings = source.settings();
  const battery = nearby?.batteryPct ?? info.batteryPct;
  const states = deviceRowStates(items, nearby?.state === 'copying');
  const newCount = states.filter((s) => s !== 'copied').length;
  const hasFacts =
    nearby !== undefined ||
    battery !== undefined ||
    info.storageUsedPct !== undefined ||
    Boolean(info.firmware);
  const saveFailed = () => toast.show("Couldn't save that. Try again.", { tone: 'error' });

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

  const rowRight = (state: DeviceRowState) => {
    if (state === 'copied') return <CopiedPill colors={colors} />;
    return state === 'copying' ? (
      // StatePill sits at the top of its box; this wrapper lets the row centre it like the other pills.
      <View>
        <StatePill stage="copying" progress={nearby?.progress ?? 0} />
      </View>
    ) : (
      <Pill tone="wait" text="Next" />
    );
  };

  return (
    <>
      <Stack.Screen
        options={{
          title: source.name,
          headerRight: () => (
            <IconButton
              icon="more"
              accessibilityLabel="More"
              onPress={() => setMenuOpen((open) => !open)}
            />
          ),
        }}
      />
      <ScrollView
        style={{ backgroundColor: colors.ground }}
        contentContainerStyle={styles.content}
        testID={screenTestIds.plaudDevice}
      >
        <View style={styles.facts} testID="device-facts">
          {hasFacts ? (
            // A zero-width line of the facts' own size: the line is as tall as its text even while only the pill is there.
            <Text
              style={[type.small, styles.factsHeight]}
              accessibilityElementsHidden
              importantForAccessibility="no-hide-descendants"
            >
              {'\u200b'}
            </Text>
          ) : null}
          {nearby ? <Pill tone="ok" text="Nearby" /> : null}
          {battery === undefined ? null : (
            <Text style={[type.small, styles.fixed, { color: colors.inkMuted }]}>
              {`Battery ${battery}%`}
            </Text>
          )}
          {info.storageUsedPct === undefined ? null : (
            <Text numberOfLines={1} style={[type.small, styles.shrink, { color: colors.inkMuted }]}>
              {`\u00b7 Storage ${info.storageUsedPct}% used`}
            </Text>
          )}
          {info.firmware ? (
            <Text style={[type.small, styles.fixed, { color: colors.inkMuted, fontFamily: mono }]}>
              fw {info.firmware}
            </Text>
          ) : null}
        </View>

        {unlocked ? null : (
          <ListRow
            icon="lock"
            title="Locked: unlock it to copy recordings"
            chevron
            onPress={() => router.push('/plaud/connect')}
          />
        )}

        <View style={[styles.card, { backgroundColor: colors.panel, borderColor: colors.edge }]}>
          <SettingsRow
            title="Copy in the background"
            description="Whenever it's in range, even with the app closed"
            right={
              <Toggle
                accessibilityLabel="Copy in the background"
                value={settings.backgroundCopy}
                onChange={(value) => source.setSettings({ backgroundCopy: value })}
                onError={saveFailed}
              />
            }
          />
          <View style={{ borderTopColor: colors.edge, borderTopWidth: 1 }}>
            <SettingsRow
              title="Delete from device after copy"
              description="Leave off if you use the recorder's own app"
              right={
                <Toggle
                  accessibilityLabel="Delete from device after copy"
                  value={settings.deleteAfterCopy}
                  onChange={(value) => source.setSettings({ deleteAfterCopy: value })}
                  onError={saveFailed}
                />
              }
            />
          </View>
        </View>

        {items.length > 0 ? (
          <>
            <SectionHeader label={`On the device · ${newCount} new`} />
            <View
              style={[styles.card, { backgroundColor: colors.panel, borderColor: colors.edge }]}
              testID="device-list"
            >
              {items.map((item, i) => (
                <View
                  key={item.externalId}
                  style={i === 0 ? null : { borderTopColor: colors.edge, borderTopWidth: 1 }}
                >
                  <ListRow
                    testID={`device-row-${item.externalId}`}
                    icon="device"
                    title={deviceRowLabel(item.recordedAt)}
                    detail={`${deviceClockLabel(item.durationMs)}${
                      states[i] === 'copied' ? '' : ` · ${sizeLabel(item.sizeBytes)}`
                    }`}
                    lines={2}
                    right={rowRight(states[i])}
                  />
                  {states[i] === 'copying' ? (
                    <View style={styles.progress}>
                      <ProgressBar value={nearby?.progress ?? 0} />
                    </View>
                  ) : null}
                </View>
              ))}
            </View>
          </>
        ) : null}
      </ScrollView>
      <BottomSheet open={menuOpen} onClose={() => setMenuOpen(false)} testID="plaud-device-menu">
        <SheetRow icon="delete" label="Forget" danger onPress={forget} />
      </BottomSheet>
    </>
  );
}

const styles = StyleSheet.create({
  missing: { flex: 1, justifyContent: 'center', padding: space.xl, gap: space.m },
  content: { paddingHorizontal: space.edge, paddingBottom: space.xl, gap: space.s },
  facts: { flexDirection: 'row', alignItems: 'center', gap: space.s },
  factsHeight: { marginRight: -space.s },
  shrink: { flexShrink: 1 },
  fixed: { flexShrink: 0 },
  card: { borderWidth: 1, borderRadius: radius.card, overflow: 'hidden' },
  pill: {
    flexShrink: 0,
    paddingHorizontal: space.s,
    paddingVertical: space.xs / 2,
    borderRadius: radius.pill,
    overflow: 'hidden',
  },
  copied: { borderWidth: 1 },
  // Over the row's bottom padding: the row is as tall copying as it is waiting or copied.
  progress: { position: 'absolute', left: space.l, right: space.l, bottom: 4 },
});
