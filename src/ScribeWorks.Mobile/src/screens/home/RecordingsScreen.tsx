/* eslint-disable scribeworks/no-raw-pressable, scribeworks/no-raw-font-size -- SCR-1133: removed when this file is brought into line */
import { useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { FlatList, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import type { NearbyDevice } from '../../core/devices/NearbyDevicesStore';
import {
  checkBluetoothAccess,
  onBluetoothGranted,
  requestBluetoothAccess,
} from '../../plaud/ble/bluetoothAccess';
import { ApiFailure, type SharedRecordingsPage } from '../../core/upload/RecordingsApi';
import type { LocalRecording } from '../../core/recordings/types';
import type { SourceKind } from '../../core/sources/types';
import { refreshMe } from '../../session/refreshMe';
import { useServices } from '../../services/ServicesProvider';
import { fonts, Icon, useTheme } from '../../theme';
import { runProgress } from '../../core/pipeline/runProgress';
import { StatePill } from '../../theme/StatePill';
import { LockScreenTag } from '../shared/LockScreenTag';
import { screenTestIds } from '../screenTestIds';
import { filterRecordings } from './filterRecordings';
import { groupRows, rowMeta, sharedMeta, sourceChips } from './recordingRows';

// P2: every recording from every source in one list, with source chips and a device card while one is nearby (D8).
export function RecordingsScreen({ now = () => new Date() }: { now?: () => Date }) {
  const { colors } = useTheme();
  const router = useRouter();
  const { repo, nearbyDevices, deviceSources, models, api, session } = useServices();
  const [, rerender] = useState(0);
  useEffect(() => models.subscribe(() => rerender((n) => n + 1)), [models]);
  // A recording can't be transcribed until the selected model is on the phone; its pill says so.
  const waitingForModel = models.state(models.selectedId()).status !== 'ready';
  const [all, setAll] = useState<LocalRecording[]>([]);
  const [filter, setFilter] = useState<SourceKind | null>(null);
  // Recordings other people shared (D9) are read from the server on each focus and never enter the repo or pipeline.
  const [shared, setShared] = useState<SharedRecordingsPage | null>(null);
  // Settings › Shared with you opens this tab with ?shared=1, which turns the Shared chip on.
  const { shared: sharedParam } = useLocalSearchParams<{ shared?: string }>();
  const [showShared, setShowShared] = useState(sharedParam === '1');
  useEffect(() => {
    if (sharedParam === '1') setShowShared(true);
  }, [sharedParam]);
  useFocusEffect(
    useCallback(() => {
      let live = true;
      api
        .listShared()
        .then((page) => live && setShared(page))
        .catch((error: unknown) => {
          // Offline or a server error: the chip stays as it was. A refused session goes through the same re-check
          // the gate uses, so a session the server ended signs out.
          if (error instanceof ApiFailure && error.kind === 'unauthorized') {
            void refreshMe(session, () => api.me());
          }
        });
      return () => {
        live = false;
      };
    }, [api, session]),
  );
  const sharedRows = shared?.rows ?? [];
  const sharedCount = shared?.counts.sharedWithMe ?? 0;
  const sharedActive = showShared && sharedCount > 0;
  // Search is local: it filters the list by title, together with the source chip.
  const [searching, setSearching] = useState(false);
  const [query, setQuery] = useState('');
  const closeSearch = () => {
    setSearching(false);
    setQuery('');
  };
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
  const rows = filterRecordings(all, filter, query);

  return (
    <View
      style={[styles.root, { backgroundColor: colors.ground }]}
      testID={screenTestIds.recordings}
    >
      {searching ? (
        <View
          style={[styles.searchBar, { backgroundColor: colors.panel, borderColor: colors.edge }]}
        >
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Close search"
            testID="search-close"
            onPress={closeSearch}
            style={styles.iconButton}
          >
            <Icon name="back" color={colors.ink} size={24} />
          </Pressable>
          <TextInput
            testID="search-input"
            autoFocus
            value={query}
            onChangeText={setQuery}
            placeholder="Search titles"
            placeholderTextColor={colors.inkMuted}
            accessibilityLabel="Search titles"
            style={[styles.searchInput, { color: colors.ink, fontFamily: fonts.regular }]}
          />
          {query.length > 0 && (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Clear search"
              testID="search-clear"
              onPress={() => setQuery('')}
              style={styles.iconButton}
            >
              <Icon name="close" color={colors.inkMuted} size={22} />
            </Pressable>
          )}
        </View>
      ) : (
        <View style={styles.headingRow}>
          <Text style={[styles.heading, { color: colors.ink }]}>Recordings</Text>
          {all.length > 0 && !sharedActive && (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Search"
              testID="search-open"
              onPress={() => setSearching(true)}
              style={styles.iconButton}
            >
              <Icon name="search" color={colors.ink} size={26} />
            </Pressable>
          )}
        </View>
      )}
      {(all.length > 0 || sharedCount > 0) && (
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          style={styles.chipScroll}
          contentContainerStyle={styles.chips}
        >
          <Chip
            label="All"
            count={all.length}
            active={filter === null && !sharedActive}
            onPress={() => {
              setFilter(null);
              setShowShared(false);
            }}
          />
          {sharedCount > 0 && (
            <Chip
              label="Shared"
              count={sharedCount}
              active={sharedActive}
              onPress={() => {
                closeSearch();
                setShowShared(true);
              }}
            />
          )}
          {chips.map((chip) => (
            <Chip
              key={chip.kind}
              label={chip.name}
              count={chip.count}
              active={filter === chip.kind && !sharedActive}
              onPress={() => {
                setFilter(chip.kind);
                setShowShared(false);
              }}
            />
          ))}
        </ScrollView>
      )}
      {paired && !bluetoothAllowed ? (
        <Pressable
          testID="bluetooth-card"
          accessibilityRole="button"
          onPress={allowBluetooth}
          style={[styles.card, { backgroundColor: colors.panel, borderColor: colors.edge }]}
        >
          <Text style={[styles.title, { color: colors.ink }]}>
            Allow Bluetooth to find your voice recorder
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
          style={[styles.deviceCard, { backgroundColor: colors.panel, borderColor: colors.edge }]}
        >
          <View style={[styles.tile, { backgroundColor: colors.ground, borderColor: colors.edge }]}>
            <Icon name="device" color={colors.ink} size={26} />
          </View>
          <View style={styles.deviceBody}>
            <View style={styles.rowTop}>
              <Text style={[styles.title, styles.rowTitle, { color: colors.ink }]}>
                {device.name} nearby
              </Text>
              {device.state === 'copying' && (
                <StatePill stage="copying" progress={device.progress} />
              )}
            </View>
            <Text style={{ color: colors.inkMuted, fontFamily: fonts.regular }}>
              {`${device.newCount} new recordings`}
              {device.batteryPct === undefined ? '' : ` · battery ${device.batteryPct}%`}
            </Text>
            {device.state === 'copying' && <Bar fraction={device.progress} />}
          </View>
        </Pressable>
      ))}
      {sharedActive ? (
        <ScrollView contentContainerStyle={styles.groups} testID="shared-list">
          <View style={styles.group}>
            <Text style={[styles.groupLabel, { color: colors.inkMuted }]}>SHARED WITH ME</Text>
            <View
              style={[
                styles.groupCard,
                { backgroundColor: colors.panel, borderColor: colors.edge },
              ]}
            >
              {sharedRows.map((item, i) => (
                <Pressable
                  key={item.id}
                  testID={`shared-row-${item.id}`}
                  accessibilityRole="button"
                  onPress={() => router.push(`/shared-recording/${item.id}`)}
                  style={[styles.row, i > 0 && { borderTopWidth: 1, borderTopColor: colors.edge }]}
                >
                  <View style={styles.rowTop}>
                    <Text
                      style={[styles.title, styles.rowTitle, { color: colors.ink }]}
                      numberOfLines={1}
                    >
                      {item.title}
                    </Text>
                    <View style={[styles.accessPill, { borderColor: colors.edgeStrong }]}>
                      <Text
                        style={{ color: colors.inkMuted, fontFamily: fonts.bold, fontSize: 13 }}
                      >
                        {item.access === 'link' ? 'Link' : 'View'}
                      </Text>
                    </View>
                  </View>
                  <View style={styles.owner}>
                    <View style={[styles.avatar, { borderColor: colors.edgeStrong }]}>
                      <Text
                        style={{ color: colors.inkMuted, fontFamily: fonts.bold, fontSize: 12 }}
                      >
                        {item.ownerName.slice(0, 1).toUpperCase()}
                      </Text>
                    </View>
                    <Text style={{ color: colors.inkMuted, fontFamily: fonts.regular }}>
                      {sharedMeta(item)}
                    </Text>
                  </View>
                </Pressable>
              ))}
            </View>
            <Text
              style={{ color: colors.inkMuted, fontFamily: fonts.regular, paddingHorizontal: 4 }}
            >
              Shared recordings play from the server. They aren't copied to this phone.
            </Text>
          </View>
        </ScrollView>
      ) : all.length === 0 ? (
        <View style={styles.empty} testID="home-empty">
          <Text style={[styles.title, { color: colors.ink }]}>No recordings yet</Text>
          <Text style={{ color: colors.inkMuted, fontFamily: fonts.regular }}>
            Tap Record to capture one, or add audio from Sources.
          </Text>
          <Pressable accessibilityRole="button" onPress={() => router.push('/sources')}>
            <Text style={{ color: colors.signalText, fontFamily: fonts.bold }}>Open Sources</Text>
          </Pressable>
        </View>
      ) : rows.length === 0 ? (
        <View style={styles.empty} testID="home-no-match">
          <Text style={[styles.title, { color: colors.ink }]}>No recordings match</Text>
          <Text style={{ color: colors.inkMuted, fontFamily: fonts.regular }}>
            Try another title or source.
          </Text>
        </View>
      ) : (
        <FlatList
          data={groupRows(rows, now())}
          keyExtractor={(g) => g.key}
          contentContainerStyle={styles.groups}
          renderItem={({ item: group }) => (
            <View style={styles.group}>
              <Text style={[styles.groupLabel, { color: colors.inkMuted }]}>{group.label}</Text>
              <View
                style={[
                  styles.groupCard,
                  { backgroundColor: colors.panel, borderColor: colors.edge },
                ]}
              >
                {group.rows.map((item, i) => (
                  <Pressable
                    key={item.id}
                    testID={`recording-row-${item.id}`}
                    accessibilityRole="button"
                    onPress={() => router.push(`/recording/${item.id}`)}
                    style={[
                      styles.row,
                      i > 0 && { borderTopWidth: 1, borderTopColor: colors.edge },
                    ]}
                  >
                    <View style={styles.rowTop}>
                      <Text
                        style={[styles.title, styles.rowTitle, { color: colors.ink }]}
                        numberOfLines={1}
                      >
                        {item.title}
                      </Text>
                      <StatePill
                        stage={item.stage}
                        progress={item.progress}
                        waitingForModel={waitingForModel}
                        failedIn={item.error?.stage}
                      />
                    </View>
                    {item.startedFrom === 'lockScreen' ? (
                      <View style={styles.metaLine}>
                        <Text style={{ color: colors.inkMuted, fontFamily: fonts.regular }}>
                          {rowMeta(item, group.key !== 'today')}
                        </Text>
                        <LockScreenTag leadingDot />
                      </View>
                    ) : (
                      <Text style={{ color: colors.inkMuted, fontFamily: fonts.regular }}>
                        {rowMeta(item, group.key !== 'today')}
                      </Text>
                    )}
                    {(item.stage === 'copying' ||
                      item.stage === 'diarizing' ||
                      item.stage === 'transcribing') &&
                      !(waitingForModel && item.stage === 'transcribing') && (
                        <Bar
                          fraction={
                            item.stage === 'copying' ? item.progress : runProgress(item).overall
                          }
                        />
                      )}
                    {item.stage === 'failed' && item.error && (
                      <Text style={{ color: colors.danger, fontFamily: fonts.regular }}>
                        {item.error.message}
                      </Text>
                    )}
                  </Pressable>
                ))}
              </View>
            </View>
          )}
        />
      )}
      <View style={styles.actions}>
        <Pressable
          accessibilityRole="button"
          onPress={() => router.push('/sources')}
          style={[styles.import, { backgroundColor: colors.panel, borderColor: colors.edgeStrong }]}
        >
          <Icon name="file" color={colors.ink} size={20} />
          <Text style={{ color: colors.ink, fontFamily: fonts.bold, fontSize: 16 }}>Import</Text>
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

function Bar({ fraction }: { fraction: number }) {
  const { colors } = useTheme();
  return (
    <View style={[styles.bar, { backgroundColor: colors.edge }]}>
      <View
        style={[
          styles.barFill,
          {
            backgroundColor: colors.info,
            width: `${Math.round(Math.min(1, Math.max(0, fraction)) * 100)}%`,
          },
        ]}
      />
    </View>
  );
}

function Chip({
  label,
  count,
  active,
  onPress,
}: {
  label: string;
  count?: number;
  active: boolean;
  onPress: () => void;
}) {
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
      <Text
        style={{
          color: active ? colors.ground : colors.inkMuted,
          fontFamily: fonts.bold,
          fontSize: 16,
        }}
      >
        {label}
        {count === undefined ? '' : ' '}
        {count === undefined ? null : <Text style={{ fontFamily: fonts.regular }}>{count}</Text>}
      </Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  metaLine: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', columnGap: 6 },
  root: { flex: 1, padding: 16, gap: 12 },
  headingRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  iconButton: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  searchBar: {
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1,
    borderRadius: 999,
    height: 48,
    paddingHorizontal: 4,
  },
  searchInput: { flex: 1, minWidth: 0, fontSize: 17, height: 44, outlineColor: 'transparent' },
  heading: { fontSize: 30, fontFamily: fonts.bold },
  chipScroll: { flexGrow: 0, flexShrink: 0 },
  chips: { flexDirection: 'row', gap: 8, alignItems: 'center' },
  chip: {
    borderWidth: 1,
    borderRadius: 999,
    paddingHorizontal: 18,
    height: 44,
    justifyContent: 'center',
  },
  card: { borderWidth: 1, borderRadius: 16, padding: 14, gap: 4 },
  deviceCard: {
    borderWidth: 1,
    borderRadius: 16,
    padding: 14,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
  },
  tile: {
    width: 52,
    height: 52,
    borderRadius: 14,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  deviceBody: { flex: 1, gap: 6 },
  title: { fontSize: 17, fontFamily: fonts.bold },
  empty: { flex: 1, justifyContent: 'center', alignItems: 'center', gap: 8 },
  groups: { gap: 16, paddingBottom: 140 },
  group: { gap: 8 },
  groupLabel: { fontSize: 13, fontFamily: fonts.bold, letterSpacing: 1.2, paddingHorizontal: 4 },
  groupCard: { borderWidth: 1, borderRadius: 16, overflow: 'hidden' },
  row: { padding: 14, gap: 6 },
  rowTop: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  // The title takes the shrink (it truncates); the pill keeps its full width.
  accessPill: { borderWidth: 1, borderRadius: 999, paddingHorizontal: 12, paddingVertical: 2.5 },
  owner: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  avatar: {
    width: 24,
    height: 24,
    borderRadius: 12,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  rowTitle: { flex: 1, flexShrink: 1, minWidth: 0 },
  bar: { height: 6, borderRadius: 3, overflow: 'hidden' },
  barFill: { height: 6, borderRadius: 3 },
  actions: {
    position: 'absolute',
    right: 20,
    bottom: 20,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  import: {
    borderWidth: 1,
    borderRadius: 999,
    paddingHorizontal: 22,
    height: 56,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  record: {
    width: 80,
    height: 80,
    borderRadius: 40,
    alignItems: 'center',
    justifyContent: 'center',
  },
  dot: { width: 28, height: 28, borderRadius: 14 },
});
