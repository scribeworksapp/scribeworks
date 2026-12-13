import { Stack, useLocalSearchParams, useRouter } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import {
  AppState,
  Linking,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  useWindowDimensions,
  View,
} from 'react-native';
import Animated, {
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';
import { languageName } from '../../core/languages/languages';
import { MicPermissionError } from '../../core/recorder/MicSource';
import type { RecorderStatus } from '../../../modules/lock-card';
import { useServices } from '../../services/ServicesProvider';
import {
  Banner,
  BottomSheet,
  chromeText,
  fonts,
  Icon,
  IconButton,
  numeric,
  radius,
  SheetRow,
  size,
  space,
  Tappable,
  type,
  useReduceMotion,
  useTheme,
  useToast,
  type IconName,
} from '../../theme';
import { LanguageChips } from '../languages/LanguageChips';
import { screenTestIds } from '../screenTestIds';
import { formatElapsed, recordLevel } from './formatElapsed';

type Sample = { n: number; level: number };

type Problem = { kind: 'permission'; canAskAgain: boolean } | { kind: 'error'; message: string };

const BARS = 80;
const TICK_MS = 100;
const BOOKMARKED_MS = 1500;
// A test recording (D8) stops by itself here.
const TEST_MS = 30_000;
const TEST_TITLE = 'Test recording';
const BAR_WIDTH = 2;
const BAR_STEP = 4; // a bar and the 2 dp gap after it
const FIRST_RECORDINGS = 3;
const UNDO_MS = 3000;
// LanguageChips scrolls sideways in one row above this many languages; the row then runs edge to edge.
const SCROLL_ABOVE = 8;
const BAR_MAX = 96; // the tallest bar: 6 dp plus the full 90 dp of level

// P3 and P10: record with the phone's microphone. What the screen shows is the native recorder's state (C3): the phase
// comes from `mic.subscribe`, the clock and the level from polling `mic.status()` on a tick, so a Stop from the lock
// screen leaves the screen as the in-app Stop does. Transcribing starts on Stop (D11).
export function RecordScreen() {
  const { colors } = useTheme();
  const router = useRouter();
  const { mic, cardPermission, lockedSync, lockedSyncSettings, setup, models, repo } =
    useServices();
  const toast = useToast();
  const windowHeight = useWindowDimensions().height;
  const sourceChip = useRef<React.ComponentRef<typeof View>>(null);
  // What the last tap asks the toast to say; shown once the screen has laid out the change.
  const pendingToast = useRef<{ text: string; detail?: string; before: string[] } | null>(null);
  const [toastTick, setToastTick] = useState(0);
  // /record?test=1, opened from the wizard's Done step (D8, K8).
  const test = useLocalSearchParams<{ test?: string }>().test === '1';
  const [status, setStatus] = useState<RecorderStatus>(() => mic.status());
  const [saving, setSaving] = useState(false);
  const [starting, setStarting] = useState(false);
  const [problem, setProblem] = useState<Problem | null>(null);
  const [levels, setLevels] = useState<Sample[]>([]);
  const [title, setTitle] = useState('');
  const [titleOpen, setTitleOpen] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [bookmarked, setBookmarked] = useState(false);
  const [cardsOn, setCardsOn] = useState<boolean | null>(null);
  // True while the system's question is still to come: an off switch is not a refusal yet.
  const [willAsk, setWillAsk] = useState(false);
  // The languages picked before Record, for this recording only; null until a chip is tapped.
  const [chosen, setChosen] = useState<string[] | null>(null);
  const [spans, setSpans] = useState(() => mic.languages());
  const [changed, setChanged] = useState(false);
  const [savedCount, setSavedCount] = useState<number | null>(null);
  const [, setModelVersion] = useState(0);
  const wasActive = useRef(false);
  const left = useRef(false);
  const savingRef = useRef(false);
  const lastElapsed = useRef(-1);
  const autoStopped = useRef(false);
  // True only once this screen has started a recording in test mode; a recording already running is left alone.
  const ownTest = useRef(false);
  const [ownTestShown, setOwnTestShown] = useState(false);
  const stopRef = useRef<() => Promise<void>>(async () => undefined);
  const sampleCount = useRef(0);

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
      setSpans(mic.languages());
      if (next.phase === 'idle') {
        setChanged(false);
        setLevels((prev) => (prev.length === 0 ? prev : []));
        lastElapsed.current = -1;
        sampleCount.current = 0;
        if (wasActive.current && !savingRef.current) leave();
        return;
      }
      wasActive.current = true;
      if (
        ownTest.current &&
        next.elapsedMs >= TEST_MS &&
        !autoStopped.current &&
        !savingRef.current
      ) {
        autoStopped.current = true;
        void stopRef.current();
      }
      if (next.meteringDb !== null && next.elapsedMs !== lastElapsed.current) {
        lastElapsed.current = next.elapsedMs;
        const sample = {
          n: sampleCount.current++,
          level: recordLevel(next.meteringDb ?? undefined),
        };
        // One more than fits: the oldest bar is still sliding out on the left.
        setLevels((prev) => [...prev, sample].slice(-(BARS + 1)));
      }
    },
    [leave, mic],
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

  // The banner: read when the screen opens and again when the person comes back from the system settings.
  useEffect(() => {
    const refresh = () =>
      void Promise.all([cardPermission.enabled(), cardPermission.willAsk()]).then(
        ([enabled, asks]) => {
          setCardsOn(enabled);
          setWillAsk(asks);
        },
      );
    refresh();
    const sub = AppState.addEventListener('change', (state) => state === 'active' && refresh());
    return () => sub.remove();
  }, [cardPermission]);

  useEffect(() => models.subscribe(() => setModelVersion((n) => n + 1)), [models]);

  // The hints show in a person's first 3 recordings, counted by the microphone recordings already saved.
  useEffect(() => {
    let current = true;
    void repo.list({ sourceKind: 'mic' }).then((rows) => current && setSavedCount(rows.length));
    return () => {
      current = false;
    };
  }, [repo]);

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
    if (test) {
      ownTest.current = true;
      setOwnTestShown(true);
      mic.setTitle(TEST_TITLE);
    }
    // A language picked before Record: the first span starts at 0:00 with it (a change this early joins that span).
    if (chosen) {
      mic.setLanguages(chosen);
      setChosen(null);
    }
    observe(mic.status());
    try {
      await cardPermission.askOnce();
      setWillAsk(false);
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
      const recording = await mic.stop();
      if (ownTest.current) await setup.setTestRecording(recording.id);
      leave();
    } catch (error) {
      fail('Recording could not be saved. The audio so far is kept on this phone.', error);
      savingRef.current = false;
      setSaving(false);
    }
  };

  stopRef.current = stop;

  const nameIt = () => {
    setMenuOpen(false);
    setTitleOpen(true);
  };

  const changeTitle = (text: string) => {
    setTitle(text);
    mic.setTitle(text);
  };

  const catalog = models.catalog();
  const model = catalog.find((m) => m.id === models.selectedId()) ?? catalog[0];
  const list = models.languages();
  const listCodes = list.map((item) => item.code);
  const only = model.languages.length === 1;
  const showChips = only || listCodes.length > 0;
  // Idle, the chips show what this recording will start with: the pick, else the defaults.
  const shown = active ? spans : mic.languages();
  const nowOn = (!active && chosen) || (shown.length > 0 ? shown[shown.length - 1].codes : []);
  const firstRuns = savedCount !== null && savedCount < FIRST_RECORDINGS;
  const unknown = only ? [] : listCodes.filter((code) => !model.languages.includes(code));
  const lastSpan = spans.length > 1 ? spans[spans.length - 1] : null;

  const toggleLanguage = (code: string) => {
    const before = [...nowOn];
    const turningOn = !before.includes(code);
    if (!active) {
      setChosen(listCodes.filter((c) => (c === code ? turningOn : before.includes(c))));
      return;
    }
    mic.setLanguages(listCodes.filter((c) => (c === code ? turningOn : before.includes(c))));
    setChanged(true);
    // The words come from what the microphone kept: a change within 10 s of the previous one merges into its span.
    const after = mic.languages();
    const last = after[after.length - 1];
    const earlier = after[after.length - 2];
    pendingToast.current = {
      text: `${languageName(code)} ${turningOn ? 'on' : 'off'}${
        earlier && last ? ` from ${formatElapsed(last.fromMs)}` : ''
      }`,
      detail: earlier ? `The part before keeps ${namesOf(earlier.codes)}` : undefined,
      before,
    };
    setToastTick((n) => n + 1);
  };

  // The toast goes above the source chip, so Pause, Stop and Bookmark stay free. The chip's place is measured after
  // the change has been laid out, because the "from" line can move it.
  useEffect(() => {
    const pending = pendingToast.current;
    if (!pending || toastTick === 0) return;
    const frame = requestAnimationFrame(() =>
      sourceChip.current?.measureInWindow((_x, y) => {
        // Cleared only here: if this effect runs again first, the next run still has the toast to show.
        pendingToast.current = null;
        toast.show(pending.text, {
          detail: pending.detail,
          durationMs: UNDO_MS,
          bottom: windowHeight - y + space.s,
          action: { label: 'Undo', onPress: () => mic.setLanguages(pending.before) },
        });
      }),
    );
    return () => cancelAnimationFrame(frame);
  }, [toastTick, toast, mic, windowHeight]);

  const live = status.phase === 'recording';
  const cardsWord = Platform.OS === 'ios' ? 'Live Activities' : 'Notifications';

  return (
    <View style={[styles.root, { backgroundColor: colors.ground }]} testID={screenTestIds.record}>
      <Stack.Screen
        options={
          active
            ? {
                headerRight: () => (
                  <IconButton
                    icon="more"
                    accessibilityLabel="More"
                    onPress={() => setMenuOpen((open) => !open)}
                  />
                ),
              }
            : {}
        }
      />
      <BottomSheet
        open={menuOpen && active}
        onClose={() => setMenuOpen(false)}
        testID="record-menu"
      >
        <SheetRow icon="edit" label="Name this recording" onPress={nameIt} />
      </BottomSheet>

      {cardsOn === false && !willAsk && (
        <View style={styles.bannerSlot}>
          <Banner
            testID="record-cards-off"
            tone="needs"
            text={`${cardsWord} off · no Stop when locked`}
            action={{ label: 'Turn on', onPress: () => void cardPermission.openSettings() }}
          />
        </View>
      )}

      {ownTestShown && (
        <Text
          testID="record-test-note"
          style={[type.small, styles.testNote, { color: colors.inkMuted }]}
        >
          Test · stops at 0:30
        </Text>
      )}
      <View testID="record-status-row" style={styles.statusRow}>
        {active && (
          <View
            style={[styles.dot, { backgroundColor: live ? colors.signalText : colors.inkMuted }]}
          />
        )}
        <Text
          {...chromeText}
          style={[styles.status, { color: live ? colors.signalText : colors.inkMuted }]}
        >
          {status.phase === 'paused' ? 'PAUSED' : active ? 'RECORDING' : 'READY'}
        </Text>
      </View>
      <Text testID="record-clock" style={[type.display, styles.clock, { color: colors.ink }]}>
        {formatElapsed(status.elapsedMs)}
      </Text>
      {/* The count's space is kept from the start, empty (and silent) while there are no bookmarks, so the first one
          never pushes the meter down. */}
      <View
        style={[styles.count, status.bookmarkCount > 0 ? null : styles.countEmpty]}
        testID={status.bookmarkCount > 0 ? 'record-bookmark-count' : undefined}
        accessibilityElementsHidden={status.bookmarkCount === 0}
        importantForAccessibility={status.bookmarkCount > 0 ? 'auto' : 'no-hide-descendants'}
      >
        <Icon name="bookmark" color={colors.inkMuted} size={18} />
        <Text style={[styles.countText, { color: colors.inkMuted }]}>
          {Math.max(1, status.bookmarkCount)}
        </Text>
      </View>
      <LevelMeter samples={levels} />

      {problem?.kind === 'permission' && (
        <View style={styles.problem} testID="record-permission-denied">
          <Text style={[styles.problemText, { color: colors.ink }]}>
            ScribeWorks needs the microphone to record. Nothing is recorded or sent until you tap
            Record.
          </Text>
          <Tappable
            accessibilityRole="button"
            onPress={() => void Linking.openSettings()}
            style={[styles.link, { borderColor: colors.edgeStrong }]}
          >
            <Text
              {...chromeText}
              style={[type.body, { color: colors.signalText, fontFamily: fonts.medium }]}
            >
              Open settings
            </Text>
          </Tappable>
        </View>
      )}
      {problem?.kind === 'error' && (
        <Text accessibilityRole="alert" style={[styles.problemText, { color: colors.danger }]}>
          {problem.message}
        </Text>
      )}

      <View
        testID="record-source"
        ref={sourceChip}
        style={[styles.chip, { borderColor: colors.edgeStrong }]}
      >
        <Icon name="mic" color={colors.inkMuted} size={20} />
        <Text {...chromeText} style={[styles.chipText, { color: colors.inkMuted }]}>
          Phone microphone
        </Text>
      </View>
      {showChips && (
        <ScrollView
          testID="record-languages-area"
          style={styles.languages}
          contentContainerStyle={styles.languagesContent}
        >
          <View style={styles.languagesHeading}>
            <Icon name="language" color={colors.inkMuted} size={16} />
            <Text {...chromeText} style={[styles.languagesTitle, { color: colors.inkMuted }]}>
              LANGUAGES
            </Text>
          </View>
          <View style={listCodes.length > SCROLL_ABOVE ? styles.chipsScroll : styles.chipsWrap}>
            <LanguageChips
              testID="record-languages"
              codes={listCodes}
              on={nowOn}
              model={model}
              onToggle={toggleLanguage}
            />
          </View>
          {lastSpan ? (
            <Text testID="record-languages-from" style={[styles.note, { color: colors.inkMuted }]}>
              {lastSpan.codes.length === 0 ? (
                <>
                  <Text style={[styles.bold, { color: colors.ink }]}>Any language</Text>
                  {` from ${formatElapsed(lastSpan.fromMs)}: each phrase is detected`}
                </>
              ) : (
                <>
                  {`${namesOf(lastSpan.codes)}${lastSpan.codes.length === 1 ? ' only' : ''} `}
                  <Text style={[styles.bold, { color: colors.ink }]}>
                    {`from ${formatElapsed(lastSpan.fromMs)}`}
                  </Text>
                </>
              )}
            </Text>
          ) : null}
          {only ? (
            firstRuns && (
              <Text style={[styles.note, { color: colors.inkMuted }]}>
                {`This model writes everything as ${languageName(model.languages[0])}.`}
              </Text>
            )
          ) : (
            <>
              {unknown.length > 0 && (
                <Text style={[styles.note, { color: colors.inkMuted }]}>
                  {`${model.shortName} doesn't know ${namesOf(unknown)}.`}
                </Text>
              )}
              {!changed &&
                !lastSpan &&
                firstRuns &&
                listCodes.length > 0 &&
                unknown.length === 0 && (
                  <Text style={[styles.note, { color: colors.inkMuted }]}>
                    {active
                      ? 'Tap to change. It applies from now on.'
                      : 'Tap to change them for this recording.'}
                  </Text>
                )}
            </>
          )}
        </ScrollView>
      )}
      {!showChips && (
        <>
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

      <View testID="record-controls" style={styles.controls}>
        <Control
          haptic="light"
          testID="record-side-left"
          label={status.phase === 'paused' ? 'Resume' : 'Pause'}
          icon={status.phase === 'paused' ? 'play' : 'pause'}
          visible={active}
          disabled={saving}
          onPress={() => void (status.phase === 'paused' ? resume() : pause())}
        />
        <View style={styles.mainColumn}>
          <View style={styles.mainStack}>
            {live && <LevelRing level={levels[levels.length - 1]?.level ?? 0} />}
            <Tappable
              testID="record-main"
              accessibilityRole="button"
              accessibilityLabel={active ? 'Stop' : 'Record'}
              disabled={saving || starting}
              haptic="medium"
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
            </Tappable>
          </View>
          <Text {...chromeText} style={[type.meta, { color: colors.inkMuted }]}>
            {active ? 'Stop' : 'Record'}
          </Text>
        </View>
        <Control
          haptic="light"
          testID="record-side-right"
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

// The meter: one bar per sample, newest on the right. Each bar sits at a fixed spot on a strip (sample n at n bar
// widths), and the strip slides left one bar width over each tick, so the bars glide instead of jumping a step ten
// times a second. Under Reduce Motion the strip jumps. Grey dots mark where the first bars will go.
function LevelMeter({ samples }: { samples: Sample[] }) {
  const { colors } = useTheme();
  const reduceMotion = useReduceMotion();
  const newest = samples.length > 0 ? samples[samples.length - 1].n : -1;
  const first = Math.max(0, newest - BARS + 1); // the sample at the left edge once the slide ends
  const scroll = useSharedValue(first);
  useEffect(() => {
    scroll.value =
      reduceMotion || first === 0
        ? first
        : withTiming(first, { duration: TICK_MS, easing: Easing.linear });
  }, [first, reduceMotion, scroll]);
  const strip = useAnimatedStyle(() => ({ transform: [{ translateX: -scroll.value * BAR_STEP }] }));
  const pending = Array.from({ length: Math.max(0, BARS - 1 - newest) }, (_, i) => newest + 1 + i);
  return (
    <View style={styles.meter} testID="record-meter">
      <Animated.View style={[styles.strip, strip]}>
        {samples.map(({ n, level }) => {
          const height = 6 + level * 90;
          return (
            <View
              key={n}
              style={[
                styles.bar,
                {
                  left: n * BAR_STEP,
                  top: (BAR_MAX - height) / 2,
                  height,
                  backgroundColor: colors.signal,
                },
              ]}
            />
          );
        })}
        {pending.map((n) => (
          <View
            key={`p${n}`}
            style={[styles.pendingDot, { left: n * BAR_STEP, backgroundColor: colors.edgeStrong }]}
          />
        ))}
      </Animated.View>
    </View>
  );
}

// A ring behind the record button that grows with the meter. It eases to each level over a whole tick, so it never
// stops between samples. Under Reduce Motion it stays still.
function LevelRing({ level }: { level: number }) {
  const { colors } = useTheme();
  const reduceMotion = useReduceMotion();
  const scale = useSharedValue(1);
  useEffect(() => {
    scale.value = reduceMotion
      ? 1
      : withTiming(1 + level * RING_GROWTH, { duration: TICK_MS, easing: Easing.linear });
  }, [level, reduceMotion, scale]);
  const animated = useAnimatedStyle(() => ({ transform: [{ scale: scale.value }] }));
  return (
    <Animated.View
      testID="record-level-ring"
      pointerEvents="none"
      style={[styles.ring, { borderColor: colors.signal }, animated]}
    />
  );
}

function Control({
  testID,
  haptic,
  label,
  caption = label,
  icon,
  visible,
  disabled,
  onPress,
}: {
  testID: string;
  haptic: 'light';
  label: string;
  caption?: string;
  icon: IconName;
  visible: boolean;
  disabled: boolean;
  onPress: () => void;
}) {
  const { colors } = useTheme();
  if (!visible) return <View testID={testID} style={styles.sideColumn} />;
  return (
    <View testID={testID} style={styles.sideColumn}>
      <Tappable
        shape="icon"
        accessibilityRole="button"
        accessibilityLabel={label}
        disabled={disabled}
        haptic={haptic}
        onPress={onPress}
        style={[styles.side, { borderColor: colors.edgeStrong }]}
      >
        <Icon name={icon} color={colors.inkMuted} size={24} />
      </Tappable>
      <Text {...chromeText} style={[type.meta, { color: colors.inkMuted }]}>
        {caption}
      </Text>
    </View>
  );
}

function namesOf(codes: readonly string[]): string {
  const names = codes.map(languageName);
  if (names.length === 0) return 'any language';
  if (names.length === 1) return names[0];
  return `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`;
}

function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

const RING_GROWTH = 0.3;
const RING_SPACE = 12; // room around the 72 dp button for the ring at its full size

const styles = StyleSheet.create({
  root: { flex: 1, alignItems: 'center', paddingHorizontal: space.edge, paddingBottom: space.xl },
  bannerSlot: { alignSelf: 'stretch', marginTop: space.s, marginBottom: space.s },
  count: { flexDirection: 'row', alignItems: 'center', gap: space.xs, marginTop: space.xs },
  countEmpty: { opacity: 0 },
  countText: { ...type.body, ...numeric },
  testNote: { marginTop: space.l },
  statusRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    alignSelf: 'stretch',
    gap: space.s,
    marginTop: space.l,
  },
  dot: { width: 8, height: 8, borderRadius: 4 },
  status: { ...type.caption, fontFamily: fonts.bold, letterSpacing: 1.8 },
  clock: { marginTop: space.s },
  meter: { flex: 1, justifyContent: 'center', alignSelf: 'stretch', overflow: 'hidden' },
  strip: { height: BAR_MAX },
  bar: { position: 'absolute', width: BAR_WIDTH, borderRadius: BAR_WIDTH / 2 },
  pendingDot: {
    position: 'absolute',
    top: (BAR_MAX - BAR_WIDTH) / 2,
    width: BAR_WIDTH,
    height: BAR_WIDTH,
    borderRadius: BAR_WIDTH / 2,
  },
  problem: { alignItems: 'center', gap: space.m, marginBottom: space.m },
  problemText: { ...type.body, textAlign: 'center', marginBottom: space.m },
  link: {
    borderWidth: 1,
    borderRadius: radius.pill,
    height: size.button,
    paddingHorizontal: space.l,
    justifyContent: 'center',
  },
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.s,
    borderWidth: 1,
    borderRadius: radius.pill,
    height: size.chip,
    paddingHorizontal: space.m,
    marginBottom: space.m,
  },
  chipText: { ...type.small },
  note: { ...type.small, textAlign: 'center' },
  languages: { alignSelf: 'stretch', flexGrow: 0, flexShrink: 1, maxHeight: 190 },
  languagesContent: { alignItems: 'center', gap: space.s, paddingBottom: space.m },
  languagesHeading: { flexDirection: 'row', alignItems: 'center', gap: space.xs },
  languagesTitle: { ...type.caption, fontFamily: fonts.bold, letterSpacing: 1.2 },
  chipsWrap: { alignSelf: 'stretch' },
  chipsScroll: { alignSelf: 'stretch', marginHorizontal: -space.edge },
  bold: { fontFamily: fonts.bold },
  noteLast: { marginBottom: space.l },
  titleInput: {
    ...type.body,
    alignSelf: 'stretch',
    borderWidth: 1,
    borderRadius: radius.control,
    height: size.button,
    paddingHorizontal: space.m,
    marginBottom: space.l,
  },
  controls: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    alignSelf: 'stretch',
  },
  sideColumn: { width: 76, alignItems: 'center', gap: space.s, paddingTop: space.m },
  mainColumn: { alignItems: 'center', gap: space.xs },
  side: {
    width: 48, // P3: 48 dp side buttons, meta captions
    height: 48,
    borderRadius: 24,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  mainStack: {
    width: size.recordButton + RING_SPACE * 2,
    height: size.recordButton + RING_SPACE * 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  ring: {
    position: 'absolute',
    width: size.recordButton,
    height: size.recordButton,
    borderRadius: size.recordButton / 2,
    borderWidth: 3,
    opacity: 0.35,
  },
  main: {
    width: size.recordButton,
    height: size.recordButton,
    borderRadius: size.recordButton / 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  stopGlyph: { width: 24, height: 24, borderRadius: 5 },
  recordGlyph: { width: 26, height: 26, borderRadius: 13 },
});
