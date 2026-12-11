/* eslint-disable scribeworks/no-raw-pressable, scribeworks/no-raw-font-size -- SCR-1133: removed when this file is brought into line */
import { useRouter } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import {
  AppState,
  Linking,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { MicPermissionError } from '../../core/recorder/MicSource';
import type { RecorderStatus } from '../../../modules/lock-card';
import { useServices } from '../../services/ServicesProvider';
import { fonts, Icon, useTheme, type IconName } from '../../theme';
import { screenTestIds } from '../screenTestIds';
import { formatElapsed, meterLevel } from './formatElapsed';

type Problem = { kind: 'permission'; canAskAgain: boolean } | { kind: 'error'; message: string };

const BARS = 40;
const TICK_MS = 200;
const BOOKMARKED_MS = 1500;

// P3 and P10: record with the phone's microphone. What the screen shows is the native recorder's state (C3): the phase
// comes from `mic.subscribe`, the clock and the level from polling `mic.status()` on a tick, so a Stop from the lock
// screen leaves the screen as the in-app Stop does. Transcribing starts on Stop (D11).
export function RecordScreen() {
  const { colors } = useTheme();
  const router = useRouter();
  const { mic, cardPermission, lockedSync, lockedSyncSettings } = useServices();
  const [status, setStatus] = useState<RecorderStatus>(() => mic.status());
  const [saving, setSaving] = useState(false);
  const [starting, setStarting] = useState(false);
  const [problem, setProblem] = useState<Problem | null>(null);
  const [levels, setLevels] = useState<number[]>([]);
  const [title, setTitle] = useState('');
  const [titleOpen, setTitleOpen] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [bookmarked, setBookmarked] = useState(false);
  const [cardsOn, setCardsOn] = useState<boolean | null>(null);
  const wasActive = useRef(false);
  const left = useRef(false);
  const savingRef = useRef(false);
  const lastElapsed = useRef(-1);

  const active = status.phase !== 'idle';

  // D8: the longer note only when locked sync is on and this phone can do it (iPhone needs iOS 26 for it).
  // Copy of the rule in lockedSync/host.ts (not an owned file); the setting is read reactively so a late load shows.
  const [, setSettingsVersion] = useState(0);
  useEffect(
    () => lockedSyncSettings.subscribe(() => setSettingsVersion((n) => n + 1)),
    [lockedSyncSettings],
  );
  const lockedSyncOn =
    lockedSyncSettings.get().transcribeWhileLocked &&
    (Platform.OS !== 'ios' || lockedSync.continuedSupported());

  // The router object is new on every render in some hosts, so only its latest `back` is kept.
  const back = useRef(router.back);
  back.current = router.back;
  const leave = useCallback(() => {
    if (left.current) return;
    left.current = true;
    back.current();
  }, []);

  // One place for every status: onStatus and the tick both land here.
  const observe = useCallback(
    (next: RecorderStatus) => {
      setStatus(next);
      if (next.phase === 'idle') {
        setLevels((prev) => (prev.length === 0 ? prev : []));
        lastElapsed.current = -1;
        if (wasActive.current && !savingRef.current) leave();
        return;
      }
      wasActive.current = true;
      if (next.meteringDb !== null && next.elapsedMs !== lastElapsed.current) {
        lastElapsed.current = next.elapsedMs;
        setLevels((prev) => [...prev, meterLevel(next.meteringDb ?? undefined)].slice(-BARS));
      }
    },
    [leave],
  );

  useEffect(() => {
    observe(mic.status());
    return mic.subscribe(observe);
  }, [mic, observe]);

  useEffect(() => {
    if (!active) return;
    const id = setInterval(() => observe(mic.status()), TICK_MS);
    return () => clearInterval(id);
  }, [active, mic, observe]);

  // The banner: read when a recording begins and again when the person comes back from the system settings.
  useEffect(() => {
    if (!active) return;
    const refresh = () => void cardPermission.enabled().then(setCardsOn);
    refresh();
    const sub = AppState.addEventListener('change', (state) => state === 'active' && refresh());
    return () => sub.remove();
  }, [active, cardPermission]);

  const fail = (what: string, error: unknown) =>
    setProblem({ kind: 'error', message: `${what} ${messageOf(error)}` });

  const start = async () => {
    setProblem(null);
    setStarting(true);
    try {
      await mic.start();
    } catch (error) {
      setStarting(false);
      setProblem(
        error instanceof MicPermissionError
          ? { kind: 'permission', canAskAgain: error.canAskAgain }
          : { kind: 'error', message: `Recording could not start. ${messageOf(error)}` },
      );
      return;
    }
    setStarting(false);
    observe(mic.status());
    try {
      await cardPermission.askOnce();
      setCardsOn(await cardPermission.enabled());
    } catch (error) {
      fail('Notifications could not be checked.', error);
    }
  };

  const pause = async () => {
    try {
      await mic.pause();
      observe(mic.status());
    } catch (error) {
      fail('Recording could not pause.', error);
    }
  };

  const resume = async () => {
    try {
      await mic.resume();
      observe(mic.status());
    } catch (error) {
      fail('Recording could not resume.', error);
    }
  };

  const bookmark = async () => {
    try {
      await mic.bookmark();
      observe(mic.status());
      setBookmarked(true);
    } catch (error) {
      fail('The bookmark could not be saved.', error);
    }
  };

  useEffect(() => {
    if (!bookmarked) return;
    const id = setTimeout(() => setBookmarked(false), BOOKMARKED_MS);
    return () => clearTimeout(id);
  }, [bookmarked]);

  const stop = async () => {
    savingRef.current = true;
    setSaving(true);
    try {
      await mic.stop();
      leave();
    } catch (error) {
      fail('Recording could not be saved. The audio so far is kept on this phone.', error);
      savingRef.current = false;
      setSaving(false);
    }
  };

  const nameIt = () => {
    setMenuOpen(false);
    setTitleOpen(true);
  };

  const changeTitle = (text: string) => {
    setTitle(text);
    mic.setTitle(text);
  };

  const live = status.phase === 'recording';
  const pending = Math.max(0, BARS - levels.length);
  const cardsWord = Platform.OS === 'ios' ? 'Live Activities' : 'Notifications';

  return (
    <View style={[styles.root, { backgroundColor: colors.ground }]} testID={screenTestIds.record}>
      <View style={styles.headerRow}>
        {active && (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="More"
            onPress={() => setMenuOpen((open) => !open)}
            hitSlop={8}
          >
            <Icon name="more" color={colors.ink} size={28} />
          </Pressable>
        )}
      </View>
      {menuOpen && active && (
        <View
          style={[styles.menu, { backgroundColor: colors.panel, borderColor: colors.edge }]}
          testID="record-menu"
        >
          <Pressable accessibilityRole="button" onPress={nameIt} style={styles.menuItem}>
            <Text style={{ color: colors.ink, fontFamily: fonts.semibold }}>
              Name this recording
            </Text>
          </Pressable>
        </View>
      )}

      {active && cardsOn === false && (
        <View
          style={[styles.banner, { backgroundColor: colors.waitSoft }]}
          testID="record-cards-off"
        >
          <Icon name="bell" color={colors.wait} size={20} />
          <View style={styles.bannerText}>
            <Text style={[styles.bannerTitle, { color: colors.wait }]}>{cardsWord} are off</Text>
            <Text style={[styles.bannerBody, { color: colors.wait }]}>
              The lock screen can't show this recording or its Stop button.
            </Text>
          </View>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Turn on"
            onPress={() => void cardPermission.openSettings()}
            style={[styles.bannerButton, { borderColor: colors.wait }]}
          >
            <Text style={{ color: colors.wait, fontFamily: fonts.medium, fontSize: 14 }}>
              Turn on
            </Text>
          </Pressable>
        </View>
      )}

      <View style={styles.statusRow}>
        {active && (
          <View
            style={[styles.dot, { backgroundColor: live ? colors.signalText : colors.inkMuted }]}
          />
        )}
        <Text style={[styles.status, { color: live ? colors.signalText : colors.inkMuted }]}>
          {status.phase === 'paused' ? 'PAUSED' : active ? 'RECORDING' : 'READY'}
        </Text>
      </View>
      <Text style={[styles.clock, { color: colors.ink }]}>{formatElapsed(status.elapsedMs)}</Text>
      {status.bookmarkCount > 0 && (
        <View style={styles.count} testID="record-bookmark-count">
          <Icon name="bookmark" color={colors.inkMuted} size={18} />
          <Text style={[styles.countText, { color: colors.inkMuted }]}>{status.bookmarkCount}</Text>
        </View>
      )}
      <View style={styles.meter} testID="record-meter">
        {levels.map((level, i) => (
          <View
            key={i}
            style={[styles.bar, { height: 6 + level * 90, backgroundColor: colors.signal }]}
          />
        ))}
        {Array.from({ length: pending }, (_, i) => (
          <View key={`p${i}`} style={[styles.pendingDot, { backgroundColor: colors.edgeStrong }]} />
        ))}
      </View>

      {problem?.kind === 'permission' && (
        <View style={styles.problem} testID="record-permission-denied">
          <Text style={[styles.problemText, { color: colors.ink }]}>
            ScribeWorks needs the microphone to record. Nothing is recorded or sent until you tap
            Record.
          </Text>
          <Pressable
            accessibilityRole="button"
            onPress={() => void Linking.openSettings()}
            style={[styles.link, { borderColor: colors.edgeStrong }]}
          >
            <Text style={{ color: colors.signalText, fontFamily: fonts.medium }}>
              Open settings
            </Text>
          </Pressable>
        </View>
      )}
      {problem?.kind === 'error' && (
        <Text accessibilityRole="alert" style={[styles.problemText, { color: colors.danger }]}>
          {problem.message}
        </Text>
      )}

      <View style={[styles.chip, { borderColor: colors.edgeStrong }]}>
        <Icon name="mic" color={colors.inkMuted} size={20} />
        <Text style={[styles.chipText, { color: colors.inkMuted }]}>Phone microphone</Text>
      </View>
      {lockedSyncOn ? (
        <Text style={[styles.note, styles.noteLast, { color: colors.inkMuted }]}>
          Lock the phone if you like. After Stop it transcribes and uploads by itself.
        </Text>
      ) : (
        <>
          <Text style={[styles.note, { color: colors.inkMuted }]}>
            Lock the phone if you like. Stop works from the lock screen.
          </Text>
          <Text style={[styles.note, styles.noteLast, { color: colors.inkMuted }]}>
            Transcribing starts when you stop.
          </Text>
        </>
      )}

      {titleOpen && active && (
        <TextInput
          accessibilityLabel="Recording title"
          autoFocus
          value={title}
          onChangeText={changeTitle}
          placeholder="Name this recording"
          placeholderTextColor={colors.inkMuted}
          style={[styles.titleInput, { color: colors.ink, borderColor: colors.edgeStrong }]}
        />
      )}

      <View style={styles.controls}>
        <Control
          label={status.phase === 'paused' ? 'Resume' : 'Pause'}
          icon={status.phase === 'paused' ? 'play' : 'pause'}
          visible={active}
          disabled={saving}
          onPress={() => void (status.phase === 'paused' ? resume() : pause())}
        />
        <View style={styles.mainColumn}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={active ? 'Stop' : 'Record'}
            disabled={saving || starting}
            onPress={() => void (active ? stop() : start())}
            style={[styles.main, { backgroundColor: colors.signal }]}
          >
            <View
              style={
                active
                  ? [styles.stopGlyph, { backgroundColor: colors.signalInk }]
                  : [styles.recordGlyph, { backgroundColor: colors.signalInk }]
              }
            />
          </Pressable>
          {active && <Text style={[styles.label, { color: colors.inkMuted }]}>Stop</Text>}
        </View>
        <Control
          label="Bookmark"
          caption={bookmarked ? 'Bookmarked' : 'Bookmark'}
          icon="bookmark"
          visible={active}
          disabled={saving}
          onPress={() => void bookmark()}
        />
      </View>
    </View>
  );
}

function Control({
  label,
  caption = label,
  icon,
  visible,
  disabled,
  onPress,
}: {
  label: string;
  caption?: string;
  icon: IconName;
  visible: boolean;
  disabled: boolean;
  onPress: () => void;
}) {
  const { colors } = useTheme();
  if (!visible) return <View style={styles.sideColumn} />;
  return (
    <View style={styles.sideColumn}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={label}
        disabled={disabled}
        onPress={onPress}
        style={[styles.side, { borderColor: colors.edgeStrong }]}
      >
        <Icon name={icon} color={colors.inkMuted} size={26} />
      </Pressable>
      <Text style={[styles.label, { color: colors.inkMuted }]}>{caption}</Text>
    </View>
  );
}

function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

const styles = StyleSheet.create({
  root: { flex: 1, alignItems: 'center', paddingHorizontal: 24, paddingTop: 4, paddingBottom: 24 },
  headerRow: { alignSelf: 'stretch', height: 32, alignItems: 'flex-end', justifyContent: 'center' },
  menu: {
    position: 'absolute',
    top: 48,
    right: 24,
    zIndex: 1,
    borderWidth: 1,
    borderRadius: 12,
    overflow: 'hidden',
  },
  menuItem: { padding: 14 },
  banner: {
    alignSelf: 'stretch',
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 10,
    borderRadius: 16,
    padding: 14,
    marginBottom: 8,
  },
  bannerText: { flex: 1, gap: 2 },
  bannerTitle: { fontSize: 14, fontFamily: fonts.bold },
  bannerBody: { fontSize: 14, fontFamily: fonts.regular, lineHeight: 20 },
  bannerButton: {
    borderWidth: 1,
    borderRadius: 14,
    paddingHorizontal: 12,
    paddingVertical: 8,
    alignSelf: 'center',
  },
  count: { flexDirection: 'row', alignItems: 'center', gap: 4, marginTop: 4 },
  countText: { fontSize: 16, fontFamily: fonts.medium },
  statusRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  dot: { width: 10, height: 10, borderRadius: 5 },
  status: { fontSize: 15, fontFamily: fonts.bold, letterSpacing: 1.8 },
  clock: { fontSize: 88, fontFamily: fonts.regular, marginTop: 24 },
  meter: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'flex-start',
    gap: 4,
    alignSelf: 'stretch',
  },
  bar: { width: 4, borderRadius: 2 },
  pendingDot: { width: 4, height: 4, borderRadius: 2 },
  problem: { alignItems: 'center', gap: 12, marginBottom: 12 },
  problemText: { fontSize: 15, fontFamily: fonts.regular, textAlign: 'center', marginBottom: 12 },
  link: { borderWidth: 1, borderRadius: 20, paddingHorizontal: 16, paddingVertical: 10 },
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    borderWidth: 1,
    borderRadius: 24,
    paddingHorizontal: 16,
    paddingVertical: 10,
    marginBottom: 14,
  },
  chipText: { fontSize: 16, fontFamily: fonts.regular },
  note: { fontSize: 15, fontFamily: fonts.regular, textAlign: 'center', lineHeight: 22 },
  noteLast: { marginBottom: 24 },
  titleInput: {
    alignSelf: 'stretch',
    borderWidth: 1,
    borderRadius: 14,
    height: 48,
    paddingHorizontal: 14,
    fontSize: 16,
    fontFamily: fonts.regular,
    marginBottom: 16,
  },
  controls: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    alignSelf: 'stretch',
  },
  sideColumn: { width: 76, alignItems: 'center', gap: 8, paddingTop: 12 },
  mainColumn: { alignItems: 'center', gap: 8 },
  side: {
    width: 52,
    height: 52,
    borderRadius: 26,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  label: { fontSize: 14, fontFamily: fonts.regular },
  main: { width: 76, height: 76, borderRadius: 38, alignItems: 'center', justifyContent: 'center' },
  stopGlyph: { width: 24, height: 24, borderRadius: 5 },
  recordGlyph: { width: 26, height: 26, borderRadius: 13 },
});
