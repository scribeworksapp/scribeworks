import { useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { FlatList, Platform, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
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
import {
  chromeText,
  Chip,
  fonts,
  Icon,
  IconButton,
  ListRow,
  radius,
  ScreenHeading,
  SectionHeader,
  size,
  space,
  Tappable,
  type,
  useTheme,
  type IconName,
} from '../../theme';
import { LiveText } from '../../theme/LiveText';
import { ProgressBar } from '../../theme/ProgressBar';
import { runProgress } from '../../core/pipeline/runProgress';
import { StatePill } from '../../theme/StatePill';
import { LockScreenTag } from '../shared/LockScreenTag';
import { FinishSetupCard } from './FinishSetupCard';
import { screenTestIds } from '../screenTestIds';
import { subscribeWhileShown } from '../subscribeWhileShown';
import { filterRecordings } from './filterRecordings';
import { recordingHref } from '../recording/recordingPreview';
import { sharedRecordingHref } from '../sharedRecording/sharedPreview';
import {
  durationLabel,
  groupRows,
  rowMeta,
  rowWhen,
  accessLabel,
  sharedMeta,
  sourceChips,
  type RowGroup,
} from './recordingRows';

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
    const off = subscribeWhileShown(repo.subscribe, load);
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
          <IconButton
            icon="back"
            accessibilityLabel="Close search"
            testID="search-close"
            onPress={closeSearch}
          />
          <TextInput
            testID="search-input"
            autoFocus
            value={query}
            onChangeText={setQuery}
            placeholder="Search titles"
            placeholderTextColor={colors.inkMuted}
            accessibilityLabel="Search titles"
            style={[type.body, styles.searchInput, { color: colors.ink }]}
          />
          {query.length > 0 && (
            <IconButton
              icon="close"
              accessibilityLabel="Clear search"
              testID="search-clear"
              onPress={() => setQuery('')}
            />
          )}
        </View>
      ) : (
        <ScreenHeading
          title="Recordings"
          right={
            all.length > 0 && !sharedActive ? (
              <IconButton
                icon="search"
                accessibilityLabel="Search"
                testID="search-open"
                onPress={() => setSearching(true)}
              />
            ) : undefined
          }
        />
      )}
      {(all.length > 0 || sharedCount > 0) && (
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          style={styles.chipScroll}
          contentContainerStyle={styles.chips}
        >
          <Chip
            testID="chip-all"
            label={`All ${all.length}`}
            selected={filter === null && !sharedActive}
            onPress={() => {
              setFilter(null);
              setShowShared(false);
            }}
          />
          {sharedCount > 0 && (
            <Chip
              label={`Shared ${sharedCount}`}
              selected={sharedActive}
              onPress={() => {
                closeSearch();
                setShowShared(true);
              }}
            />
          )}
          {chips.map((chip) => (
            <Chip
              key={chip.kind}
              testID={`chip-${chip.kind}`}
              label={`${chip.name} ${chip.count}`}
              selected={filter === chip.kind && !sharedActive}
              onPress={() => {
                setFilter(chip.kind);
                setShowShared(false);
              }}
            />
          ))}
        </ScrollView>
      )}
      <FinishSetupCard />
      {paired && !bluetoothAllowed ? (
        <Tappable
          testID="bluetooth-card"
          accessibilityRole="button"
          onPress={allowBluetooth}
          style={[styles.card, { backgroundColor: colors.panel, borderColor: colors.edge }]}
        >
          <Text style={[type.body, styles.bold, { color: colors.ink }]}>
            Allow Bluetooth to find your voice recorder
          </Text>
          <Text style={[type.small, { color: bluetoothMessage ? colors.danger : colors.inkMuted }]}>
            {bluetoothMessage ?? 'Tap to allow it. New recordings copy when it is nearby.'}
          </Text>
        </Tappable>
      ) : null}
      {devices.map((device) => (
        <Tappable
          key={device.id}
          testID={`device-card-${device.id}`}
          accessibilityRole="button"
          onPress={() => router.push(`/plaud/${device.id}`)}
          style={[
            styles.card,
            styles.deviceCard,
            { backgroundColor: colors.panel, borderColor: colors.edge },
          ]}
        >
          <SourceTile kind="plaud" />
          <View style={styles.deviceBody}>
            <View style={styles.rowTop}>
              <Text
                numberOfLines={1}
                style={[type.body, styles.bold, styles.rowTitle, { color: colors.ink }]}
              >
                {device.name} nearby
              </Text>
              {device.state === 'copying' && (
                <StatePill stage="copying" progress={device.progress} />
              )}
            </View>
            <LiveText
              testID={`device-meta-${device.id}`}
              text={deviceMeta(device.newCount, device.batteryPct)}
              widest={deviceMeta(999, 100)}
              style={[type.small, { color: colors.inkMuted }]}
            />
          </View>
          {device.state === 'copying' && (
            <View style={styles.deviceBar}>
              <ProgressBar value={device.progress} />
            </View>
          )}
        </Tappable>
      ))}
      {sharedActive ? (
        <ScrollView contentContainerStyle={styles.groups} testID="shared-list">
          <SectionHeader label="SHARED WITH ME" />
          <View
            style={[styles.groupCard, { backgroundColor: colors.panel, borderColor: colors.edge }]}
          >
            {sharedRows.map((item, i) => (
              <View
                key={item.id}
                style={
                  i > 0 && { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.edge }
                }
              >
                <ListRow
                  testID={`shared-row-${item.id}`}
                  title={item.title}
                  detail={sharedMeta(item)}
                  lines={2}
                  onPress={() =>
                    router.push(
                      sharedRecordingHref({
                        id: item.id,
                        title: item.title,
                        ownerName: item.ownerName,
                        recordedLabel: item.recordedLabel,
                        lengthLabel: item.lengthLabel,
                      }),
                    )
                  }
                  right={
                    accessLabel(item) === null ? undefined : (
                      <View style={[styles.accessPill, { borderColor: colors.edgeStrong }]}>
                        <Text {...chromeText} style={[type.caption, { color: colors.inkMuted }]}>
                          {accessLabel(item)}
                        </Text>
                      </View>
                    )
                  }
                />
              </View>
            ))}
          </View>
          <Text style={[type.small, styles.note, { color: colors.inkMuted }]}>
            Shared recordings play from the server. They aren't copied to this phone.
          </Text>
        </ScrollView>
      ) : all.length === 0 ? (
        <View style={styles.empty} testID="home-empty">
          <Text
            style={[
              type.title,
              Platform.OS === 'ios' && styles.iosEmptyTitle,
              { color: colors.ink },
            ]}
          >
            No recordings yet
          </Text>
          <Text style={[type.body, styles.emptyText, { color: colors.inkMuted }]}>
            Tap Record to capture one, or add audio from Sources.
          </Text>
          <Tappable accessibilityRole="button" onPress={() => router.push('/sources')}>
            <Text {...chromeText} style={[type.body, styles.bold, { color: colors.signalText }]}>
              Open Sources
            </Text>
          </Tappable>
        </View>
      ) : rows.length === 0 ? (
        <View style={styles.empty} testID="home-no-match">
          <Text style={[type.title, { color: colors.ink }]}>No recordings match</Text>
          <Text style={[type.body, styles.emptyText, { color: colors.inkMuted }]}>
            Try another title or source.
          </Text>
        </View>
      ) : (
        <FlatList
          data={groupRows(rows, now())}
          keyExtractor={(g) => g.key}
          contentContainerStyle={styles.groups}
          renderItem={({ item: group }) => (
            <View>
              <SectionHeader label={group.label} />
              <View
                style={[
                  styles.groupCard,
                  { backgroundColor: colors.panel, borderColor: colors.edge },
                ]}
              >
                {group.rows.map((item, i) => (
                  <RecordingRow
                    key={item.id}
                    item={item}
                    group={group.key}
                    first={i === 0}
                    waitingForModel={waitingForModel}
                  />
                ))}
              </View>
            </View>
          )}
        />
      )}
      <View style={styles.actions}>
        <Tappable
          accessibilityRole="button"
          onPress={() => router.push('/sources')}
          style={[styles.import, { backgroundColor: colors.panel, borderColor: colors.edgeStrong }]}
        >
          <Icon name="file" color={colors.ink} size={20} />
          <Text
            {...chromeText}
            style={[
              type.body,
              styles.bold,
              Platform.OS === 'ios' && styles.iosImportLabel,
              { color: colors.ink },
            ]}
          >
            Import
          </Text>
        </Tappable>
        <Tappable
          accessibilityRole="button"
          accessibilityLabel="Record"
          haptic="medium"
          onPress={() => router.push('/record')}
          style={[styles.record, { backgroundColor: colors.signal }]}
        >
          <View style={[styles.dot, { backgroundColor: colors.signalInk }]} />
        </Tappable>
      </View>
    </View>
  );
}

// "3 new recordings · battery 64%": one line, so a count of 10 or more never wraps the card taller.
const deviceMeta = (newCount: number, batteryPct: number | undefined) =>
  `${newCount} new recordings${batteryPct === undefined ? '' : ` · battery ${batteryPct}%`}`;

const sourceIcons: Record<SourceKind, IconName> = { plaud: 'device', mic: 'mic', file: 'file' };

function SourceTile({ kind }: { kind: SourceKind }) {
  const { colors } = useTheme();
  return (
    <View style={[styles.tile, { backgroundColor: colors.ground, borderColor: colors.edge }]}>
      <Icon name={sourceIcons[kind]} color={colors.ink} size={16} />
    </View>
  );
}

// One row: the title across the whole width, on two lines when it needs them, and under it the meta line with the state
// pill on the right. It opens the recording page with a preview, so the page draws its header in the first frame.
function RecordingRow({
  item,
  group,
  first,
  waitingForModel,
}: {
  item: LocalRecording;
  group: RowGroup['key'];
  first: boolean;
  waitingForModel: boolean;
}) {
  const { colors } = useTheme();
  const router = useRouter();
  const meta = rowMeta(item, group);
  // A row the server transcribes never waits for the phone's model.
  const waitsForModel = waitingForModel && !item.transcribeOn;
  const progressing =
    (item.stage === 'copying' ||
      item.stage === 'diarizing' ||
      item.stage === 'transcribing' ||
      (item.stage === 'on_server' && runProgress(item).overall > 0)) &&
    !(waitsForModel && item.stage === 'transcribing');
  const open = () =>
    router.push(
      recordingHref({
        id: item.id,
        title: item.title,
        when: rowWhen(item, group),
        duration: durationLabel(item.durationMs),
        sourceKind: item.sourceKind,
        sourceName: item.sourceName,
        stage: item.stage,
        progress: item.progress === undefined ? undefined : String(item.progress),
      }),
    );
  return (
    <Tappable
      shape="row"
      testID={`recording-row-${item.id}`}
      accessibilityRole="button"
      onPress={open}
      style={[
        styles.row,
        !first && { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.edge },
      ]}
      pressedStyle={{ backgroundColor: colors.edge }}
    >
      <SourceTile kind={item.sourceKind} />
      <View style={styles.rowText}>
        <Text
          testID={`recording-title-${item.id}`}
          numberOfLines={2}
          style={[type.body, styles.bold, { color: colors.ink }]}
        >
          {item.title}
        </Text>
        <View style={styles.rowTop}>
          {item.startedFrom === 'lockScreen' ? (
            <View style={[styles.metaLine, styles.rowTitle]}>
              <Text
                numberOfLines={1}
                style={[type.small, styles.metaText, { color: colors.inkMuted }]}
              >
                {meta}
              </Text>
              <LockScreenTag leadingDot />
            </View>
          ) : item.stage === 'failed' && item.error ? (
            <Text
              numberOfLines={1}
              style={[type.small, styles.rowTitle, { color: colors.inkMuted }]}
            >
              <Text style={{ color: colors.danger }}>{item.error.message}</Text>
              {` · ${meta}`}
            </Text>
          ) : (
            <Text
              testID={`recording-meta-${item.id}`}
              numberOfLines={1}
              style={[type.small, styles.rowTitle, { color: colors.inkMuted }]}
            >
              {meta}
            </Text>
          )}
          <StatePill
            stage={item.stage}
            progress={item.progress}
            waitingForModel={waitsForModel}
            failedIn={item.error?.stage}
            forServer={item.transcribeOn !== undefined}
            server={item.server}
          />
        </View>
      </View>
      {progressing && (
        <View style={styles.rowBar}>
          <ProgressBar
            testID={`recording-bar-${item.id}`}
            value={item.stage === 'copying' ? item.progress : runProgress(item).overall}
          />
        </View>
      )}
    </Tappable>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, gap: space.s },
  bold: { fontFamily: fonts.bold },
  searchBar: {
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1,
    borderRadius: radius.pill,
    height: size.touchTarget + space.s,
    marginHorizontal: space.edge,
    marginTop: space.s,
    paddingHorizontal: space.xs,
  },
  searchInput: { flex: 1, minWidth: 0, height: size.touchTarget, outlineColor: 'transparent' },
  chipScroll: { flexGrow: 0, flexShrink: 0 },
  chips: {
    flexDirection: 'row',
    gap: space.s,
    alignItems: 'center',
    paddingHorizontal: space.edge,
  },
  card: {
    borderWidth: 1,
    borderRadius: radius.card,
    padding: space.m,
    gap: space.xs,
    marginHorizontal: space.edge,
  },
  deviceCard: { flexDirection: 'row', alignItems: 'center', gap: space.m },
  tile: {
    width: 32, // P2's row source tile (.rr .si): 32 × 32, radius 8, 16 dp icon
    height: 32,
    borderRadius: 8,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  deviceBody: { flex: 1, gap: space.xs },
  // Drawn over the card's bottom padding, clear of the tile, so copying adds no row.
  deviceBar: { position: 'absolute', left: space.m + 32 + space.m, right: space.m, bottom: 4 },
  empty: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    gap: space.s,
    paddingHorizontal: space.edge,
  },
  emptyText: { textAlign: 'center' },
  iosEmptyTitle: { alignSelf: 'stretch', textAlign: 'center' },
  groups: { paddingHorizontal: space.edge, paddingBottom: 140 }, // P2: clear of Import and the record button
  groupCard: { borderWidth: 1, borderRadius: radius.card, overflow: 'hidden' },
  note: { paddingHorizontal: space.xs, paddingTop: space.s },
  row: {
    // 58 at normal text size; grows with the text, so the bar never touches the words.
    minHeight: size.listRow2,
    paddingVertical: 9,
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.m,
    paddingHorizontal: space.m,
  },
  rowText: { flex: 1, minWidth: 0 },
  rowTop: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: space.s,
  },
  rowTitle: { flex: 1, flexShrink: 1, minWidth: 0 },
  rowBar: { position: 'absolute', left: space.m + 32 + space.m, right: space.m, bottom: 4 }, // P2: under the text, clear of the tile
  metaLine: { flexDirection: 'row', alignItems: 'center', columnGap: space.xs },
  metaText: { flexShrink: 1 },
  accessPill: {
    borderWidth: 1,
    borderRadius: radius.pill,
    paddingHorizontal: space.s,
    paddingVertical: 1,
  },
  actions: {
    position: 'absolute',
    right: space.edge,
    bottom: space.edge,
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.m,
  },
  import: {
    borderWidth: 1,
    borderRadius: radius.pill,
    paddingHorizontal: space.l,
    height: size.button,
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.s,
  },
  iosImportLabel: { minWidth: space.xxl * 2 },
  record: {
    width: size.fab,
    height: size.fab,
    borderRadius: radius.pill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  dot: { width: 22, height: 22, borderRadius: 11 }, // the mock-up's record dot
});
