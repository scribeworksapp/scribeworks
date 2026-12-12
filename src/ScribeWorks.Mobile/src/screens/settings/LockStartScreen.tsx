import { useFocusEffect, useRouter } from 'expo-router';
import { useCallback, useState, type ReactNode } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import type { AddTileResult } from '../../../modules/lock-card';
import type { LockStartReadiness } from '../../core/recorder/LockStartSetup';
import { useServices } from '../../services/ServicesProvider';
import {
  Button,
  Icon,
  ListRow,
  radius,
  SectionHeader,
  SettingsRow,
  space,
  Toggle,
  type,
  useTheme,
  useToast,
} from '../../theme';
import { screenTestIds } from '../screenTestIds';

function Card({ children, strong }: { children: ReactNode; strong?: boolean }) {
  const { colors } = useTheme();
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

function Divider() {
  const { colors } = useTheme();
  return <View style={[styles.divider, { backgroundColor: colors.edge }]} />;
}

// A readiness row: the title and what it is for, then either the action that fixes it or its state.
function Item(props: {
  title: string;
  desc?: string;
  value?: string;
  testID?: string;
  action?: { label: string; onPress: () => void };
}) {
  const { action } = props;
  return (
    <SettingsRow
      title={props.title}
      description={props.desc}
      value={props.value}
      testID={props.testID}
      right={
        action ? (
          <Button size="small" variant="primary" label={action.label} onPress={action.onPress} />
        ) : undefined
      }
    />
  );
}

// The lock-screen start setup page: P11 on Android, P13 on iPhone. The platform comes from the readiness (C6).
export function LockStartScreen() {
  const { colors } = useTheme();
  const toast = useToast();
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

  const setEnabled = async (value: boolean) => {
    try {
      await lockStart.setEnabled(value);
    } finally {
      // Not awaited: the Toggle finishes its own save and rollback before the real value reaches it.
      void reload();
    }
  };

  const root = { flex: 1, backgroundColor: colors.ground };
  if (readiness === null) return <View testID={screenTestIds.lockStart} style={root} />;

  const ios = readiness.platform === 'ios';
  const micOk = readiness.mic === 'allowed';
  const tile = (() => {
    if (readiness.tileAdded) return { done: true, desc: 'In Quick Settings', value: 'Added' };
    if (tileResult === 'unsupported')
      return { done: false, desc: 'Add it from the Quick Settings edit screen', value: undefined };
    return { done: false, desc: 'Not in Quick Settings yet', value: undefined };
  })();
  const openButtons = () => router.push('/buttons-and-shortcuts');

  return (
    <ScrollView
      style={{ backgroundColor: colors.ground }}
      contentContainerStyle={styles.content}
      testID={screenTestIds.lockStart}
    >
      <Card>
        <SettingsRow
          title="Start recording from the lock screen"
          description="The phone stays locked"
          right={
            <Toggle
              accessibilityLabel="Start recording from the lock screen"
              value={readiness.enabled}
              onChange={setEnabled}
              onError={() => toast.show("Couldn't change this. Try again.", { tone: 'error' })}
            />
          }
        />
      </Card>
      <View style={[styles.risk, { backgroundColor: colors.waitSoft }]}>
        <Icon name="warning" color={colors.wait} size={18} />
        <Text style={[type.small, styles.riskText, { color: colors.ink }]}>
          {ios
            ? 'Anyone holding your phone can start a recording. The orange mic dot and the Live Activity always show. Stopping always saves.'
            : 'Anyone holding your phone can start a recording. The green mic dot and the recording notification always show. Stopping always saves.'}
        </Text>
      </View>

      {ios ? (
        <>
          <Card>
            <Item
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
          <SectionHeader label="Put it on your lock screen" />
          <Card>
            <View style={styles.steps}>
              <Text style={[type.body, { color: colors.ink }]}>
                1. Touch and hold the Lock Screen, then tap Customise.
              </Text>
              <Text style={[type.body, { color: colors.ink }]}>
                2. Tap − on a bottom button, then +.
              </Text>
              <Text style={[type.body, { color: colors.ink }]}>3. Pick ScribeWorks · Record.</Text>
              <Text style={[type.small, { color: colors.inkMuted }]}>
                It is also in Control Center.
              </Text>
            </View>
          </Card>
          <Card>
            <ListRow title="Siri" detail={'"Start a recording in ScribeWorks"'} />
            <Divider />
            <ListRow
              icon="phoneButton"
              title="Action button and Back Tap"
              detail="Start with a button on your iPhone"
              chevron
              onPress={openButtons}
            />
          </Card>
        </>
      ) : (
        <>
          <SectionHeader label="Ready on this phone" />
          <Card>
            <Item
              title="Microphone"
              desc="Needed to record"
              value={micOk ? 'Allowed' : undefined}
              action={
                micOk ? undefined : { label: 'Allow', onPress: act(() => lockStart.requestMic()) }
              }
            />
            <Divider />
            <Item
              title="Notifications"
              desc="Shows the recording on the lock screen"
              value={readiness.cards ? 'Allowed' : undefined}
              action={
                readiness.cards
                  ? undefined
                  : { label: 'Turn on', onPress: act(() => lockStart.requestCards()) }
              }
            />
            <Divider />
            <Item
              title="Record tile"
              testID="lock-start-tile"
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
          <SectionHeader label="Other ways to start" />
          <Card strong>
            <ListRow
              icon="phoneButton"
              title="Side key and Quick Tap"
              testID="lock-start-side-key"
              detail="Start with a button on your phone"
              value={readiness.recordEntry ? 'On' : 'Off'}
              chevron
              onPress={openButtons}
            />
          </Card>
        </>
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  content: { padding: space.edge, gap: space.m },
  card: {
    borderWidth: StyleSheet.hairlineWidth * 2,
    borderRadius: radius.card,
    overflow: 'hidden',
  },
  divider: { height: StyleSheet.hairlineWidth },
  risk: {
    flexDirection: 'row',
    gap: space.m,
    padding: space.inset,
    borderRadius: radius.card,
    alignItems: 'flex-start',
  },
  riskText: { flex: 1 },
  steps: { padding: space.l, gap: space.s },
});
