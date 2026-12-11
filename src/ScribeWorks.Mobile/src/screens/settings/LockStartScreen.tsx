/* eslint-disable scribeworks/no-raw-pressable, scribeworks/no-raw-font-size -- SCR-1133: removed when this file is brought into line */
import { useFocusEffect, useRouter } from 'expo-router';
import { useCallback, useState, type ReactNode } from 'react';
import { Pressable, ScrollView, StyleSheet, Switch, Text, View } from 'react-native';
import type { AddTileResult } from '../../../modules/lock-card';
import type { LockStartReadiness } from '../../core/recorder/LockStartSetup';
import { useServices } from '../../services/ServicesProvider';
import { fonts, Icon, useTheme } from '../../theme';
import { screenTestIds } from '../screenTestIds';

type Colors = ReturnType<typeof useTheme>['colors'];

function Check({ done, colors }: { done: boolean; colors: Colors }) {
  return (
    <View
      style={[
        styles.check,
        done
          ? { backgroundColor: colors.okSoft }
          : { borderColor: colors.edgeStrong, borderStyle: 'dashed', borderWidth: 1 },
      ]}
    >
      {done ? <Icon name="check" color={colors.ok} size={16} /> : null}
    </View>
  );
}

function Item(props: {
  title: string;
  desc?: string;
  done: boolean;
  value?: string;
  action?: { label: string; onPress: () => void };
  last?: boolean;
  colors: Colors;
}) {
  const { colors } = props;
  return (
    <View style={[styles.item, { borderColor: colors.edge }, props.last && styles.last]}>
      <Check done={props.done} colors={colors} />
      <View style={styles.grow}>
        <Text style={[styles.title, { color: colors.ink }]}>{props.title}</Text>
        {props.desc ? (
          <Text style={[styles.desc, { color: colors.inkMuted }]}>{props.desc}</Text>
        ) : null}
      </View>
      {props.action ? (
        <Pressable
          accessibilityRole="button"
          style={[styles.button, { backgroundColor: colors.signal }]}
          onPress={props.action.onPress}
        >
          <Text style={[styles.buttonText, { color: colors.signalInk }]}>{props.action.label}</Text>
        </Pressable>
      ) : props.value ? (
        <Text style={[styles.desc, { color: colors.inkMuted }]}>{props.value}</Text>
      ) : null}
    </View>
  );
}

function ButtonsRow(props: {
  title: string;
  desc: string;
  value?: string;
  ringed?: boolean;
  onPress: () => void;
  colors: Colors;
}) {
  const { colors } = props;
  return (
    <Pressable
      accessibilityRole="button"
      style={[
        styles.item,
        styles.last,
        props.ringed && [styles.ringed, { borderColor: colors.ink }],
      ]}
      onPress={props.onPress}
    >
      <Icon name="phoneButton" color={colors.ink} size={24} />
      <View style={styles.grow}>
        <Text style={[styles.title, { color: colors.ink }]}>{props.title}</Text>
        <Text style={[styles.desc, { color: colors.inkMuted }]}>{props.desc}</Text>
      </View>
      {props.value ? (
        <Text style={[styles.desc, { color: colors.inkMuted }]}>{props.value}</Text>
      ) : null}
      <Icon name="forward" color={colors.inkMuted} size={20} />
    </Pressable>
  );
}

function Header({ children, colors }: { children: string; colors: Colors }) {
  return <Text style={[styles.header, { color: colors.inkMuted }]}>{children}</Text>;
}

function Card({
  children,
  colors,
  strong,
}: {
  children: ReactNode;
  colors: Colors;
  strong?: boolean;
}) {
  return (
    <View
      style={[
        styles.card,
        { backgroundColor: colors.panel, borderColor: strong ? colors.ink : colors.edge },
      ]}
    >
      {children}
    </View>
  );
}

// The lock-screen start setup page: P11 on Android, P13 on iPhone. The platform comes from the readiness (C6).
export function LockStartScreen() {
  const { colors, scheme } = useTheme();
  const { lockStart } = useServices();
  const router = useRouter();
  const [readiness, setReadiness] = useState<LockStartReadiness | null>(null);
  const [tileResult, setTileResult] = useState<AddTileResult | null>(null);

  const reload = useCallback(async () => setReadiness(await lockStart.readiness()), [lockStart]);
  useFocusEffect(
    useCallback(() => {
      void reload();
    }, [reload]),
  );

  const act = (run: () => Promise<unknown>) => async () => {
    await run();
    await reload();
  };

  const root = { flex: 1, backgroundColor: colors.ground };
  if (readiness === null) return <View testID={screenTestIds.lockStart} style={root} />;

  const ios = readiness.platform === 'ios';
  const track = { false: colors.edge, true: colors.ok };
  const thumb = readiness.enabled || scheme === 'light' ? '#ffffff' : colors.edgeStrong;
  const micOk = readiness.mic === 'allowed';
  const tile = (() => {
    if (readiness.tileAdded) return { done: true, desc: undefined, value: 'Added' };
    if (tileResult === 'unsupported')
      return { done: false, desc: 'Add it from the Quick Settings edit screen', value: undefined };
    return { done: false, desc: 'Not in Quick Settings yet', value: undefined };
  })();

  return (
    <ScrollView
      style={{ backgroundColor: colors.ground }}
      contentContainerStyle={styles.content}
      testID={screenTestIds.lockStart}
    >
      <Card colors={colors}>
        <View style={styles.switchRow}>
          <View style={styles.grow}>
            <Text style={[styles.title, { color: colors.ink }]}>
              Start recording from the lock screen
            </Text>
            <Text style={[styles.desc, { color: colors.inkMuted }]}>The phone stays locked</Text>
          </View>
          <Switch
            accessibilityLabel="Start recording from the lock screen"
            value={readiness.enabled}
            trackColor={track}
            thumbColor={thumb}
            onValueChange={(value) => void act(() => lockStart.setEnabled(value))()}
          />
        </View>
      </Card>
      <View style={[styles.risk, { backgroundColor: colors.waitSoft }]}>
        <Icon name="warning" color={colors.wait} size={22} />
        <Text style={[styles.riskText, { color: colors.ink }]}>
          {ios
            ? 'Anyone holding your phone can start a recording. The orange mic dot and the Live Activity always show. Stopping always saves.'
            : 'Anyone holding your phone can start a recording. The green mic dot and the recording notification always show. Stopping always saves.'}
        </Text>
      </View>

      {ios ? (
        <>
          <Card colors={colors}>
            <Item
              last
              colors={colors}
              done={micOk && readiness.cards}
              title="Microphone, Live Activities"
              value={micOk && readiness.cards ? 'Allowed' : undefined}
              action={
                micOk && readiness.cards
                  ? undefined
                  : micOk
                    ? { label: 'Turn on', onPress: act(() => lockStart.requestCards()) }
                    : { label: 'Allow', onPress: act(() => lockStart.requestMic()) }
              }
            />
          </Card>
          <Header colors={colors}>PUT IT ON YOUR LOCK SCREEN</Header>
          <Card colors={colors}>
            <View style={styles.steps}>
              <Text style={[styles.step, { color: colors.ink }]}>
                1. Touch and hold the Lock Screen, then tap Customise.
              </Text>
              <Text style={[styles.step, { color: colors.ink }]}>
                2. Tap − on a bottom button, then +.
              </Text>
              <Text style={[styles.step, { color: colors.ink }]}>
                3. Pick ScribeWorks · Record.
              </Text>
              <Text style={[styles.desc, { color: colors.inkMuted }]}>
                It is also in Control Center.
              </Text>
            </View>
          </Card>
          <Card colors={colors}>
            <View style={[styles.item, { borderColor: colors.edge }]}>
              <View style={styles.grow}>
                <Text style={[styles.title, { color: colors.ink }]}>Siri</Text>
                <Text style={[styles.desc, { color: colors.inkMuted }]}>
                  &quot;Start a recording in ScribeWorks&quot;
                </Text>
              </View>
            </View>
            <ButtonsRow
              colors={colors}
              ringed
              title="Action button and Back Tap"
              desc="Start with a button on your iPhone"
              onPress={() => router.push('/buttons-and-shortcuts')}
            />
          </Card>
        </>
      ) : (
        <>
          <Header colors={colors}>READY ON THIS PHONE</Header>
          <Card colors={colors}>
            <Item
              colors={colors}
              done={micOk}
              title="Microphone"
              desc="Needed to record"
              value={micOk ? 'Allowed' : undefined}
              action={
                micOk ? undefined : { label: 'Allow', onPress: act(() => lockStart.requestMic()) }
              }
            />
            <Item
              colors={colors}
              done={readiness.cards}
              title="Notifications"
              desc="Shows the recording on the lock screen"
              value={readiness.cards ? 'Allowed' : undefined}
              action={
                readiness.cards
                  ? undefined
                  : { label: 'Turn on', onPress: act(() => lockStart.requestCards()) }
              }
            />
            <Item
              last
              colors={colors}
              done={tile.done}
              title="Record tile"
              desc={tile.desc}
              value={tile.value}
              action={
                tile.done || tileResult === 'unsupported'
                  ? undefined
                  : {
                      label: 'Add tile',
                      onPress: act(async () => setTileResult(await lockStart.requestAddTile())),
                    }
              }
            />
          </Card>
          <Header colors={colors}>OTHER WAYS TO START</Header>
          <Card colors={colors} strong>
            <ButtonsRow
              colors={colors}
              title="Side key and Quick Tap"
              desc="Start with a button on your phone"
              value={readiness.recordEntry ? 'On' : 'Off'}
              onPress={() => router.push('/buttons-and-shortcuts')}
            />
          </Card>
        </>
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  content: { padding: 16, gap: 16 },
  card: { borderWidth: 1, borderRadius: 20, overflow: 'hidden' },
  switchRow: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 20 },
  risk: { flexDirection: 'row', gap: 12, padding: 16, borderRadius: 20, alignItems: 'flex-start' },
  riskText: { flex: 1, fontFamily: fonts.regular, fontSize: 18 },
  header: { fontFamily: fonts.bold, fontSize: 14, letterSpacing: 1, paddingHorizontal: 4 },
  item: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    padding: 20,
    borderBottomWidth: 1,
  },
  last: { borderBottomWidth: 0 },
  ringed: {
    borderWidth: 1,
    borderBottomWidth: 1,
    borderBottomLeftRadius: 20,
    borderBottomRightRadius: 20,
  },
  check: {
    width: 28,
    height: 28,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  grow: { flex: 1 },
  title: { fontFamily: fonts.bold, fontSize: 18 },
  desc: { fontFamily: fonts.regular, fontSize: 16 },
  button: { borderRadius: 12, paddingHorizontal: 16, paddingVertical: 10 },
  buttonText: { fontFamily: fonts.bold, fontSize: 18 },
  steps: { padding: 20, gap: 8 },
  step: { fontFamily: fonts.regular, fontSize: 18 },
});
