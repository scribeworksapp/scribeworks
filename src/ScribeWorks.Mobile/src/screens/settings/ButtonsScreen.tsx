import { useFocusEffect, useRouter } from 'expo-router';
import { useCallback, useState, type ReactNode } from 'react';
import { Image, type ImageSourcePropType, ScrollView, StyleSheet, Text, View } from 'react-native';
import type { LockStartReadiness } from '../../core/recorder/LockStartSetup';
import {
  androidGuides,
  iphoneGuide,
  type GuideText,
  type MakerGuide,
} from '../../core/recorder/phoneShortcuts';
import { useServices } from '../../services/ServicesProvider';
import {
  Button,
  fonts,
  Icon,
  radius,
  SectionHeader,
  SettingsRow,
  space,
  Tappable,
  Toggle,
  type,
  useTheme,
  useToast,
} from '../../theme';
import appIcon from '../../../assets/app-icon-1024.png';
import { screenTestIds } from '../screenTestIds';

function Card({ children }: { children: ReactNode }) {
  const { colors } = useTheme();
  return (
    <View style={[styles.card, { backgroundColor: colors.panel, borderColor: colors.edge }]}>
      {children}
    </View>
  );
}

function Divider() {
  const { colors } = useTheme();
  return <View style={[styles.divider, { backgroundColor: colors.edge }]} />;
}

function Rich({ text, style }: { text: GuideText; style?: object }) {
  const { colors } = useTheme();
  return (
    <Text style={[type.body, { color: colors.ink }, style]}>
      {text.map((segment, index) => (
        <Text key={index} style={segment.bold ? styles.bold : undefined}>
          {segment.text}
        </Text>
      ))}
    </Text>
  );
}

function StepRow({ number, text }: { number: number; text: GuideText }) {
  const { colors } = useTheme();
  return (
    <View style={styles.stepRow}>
      <View style={[styles.badge, { backgroundColor: colors.edge }]}>
        <Text style={[type.meta, styles.badgeText, { color: colors.ink }]}>{number}</Text>
      </View>
      <Rich text={text} style={[type.small, styles.grow, { color: colors.inkDim }]} />
    </View>
  );
}

function Steps({ steps }: { steps: GuideText[] }) {
  return (
    <View style={styles.steps}>
      {steps.map((step, index) => (
        <StepRow key={index} number={index + 1} text={step} />
      ))}
    </View>
  );
}

function CardTitle({ title }: { title: string }) {
  const { colors } = useTheme();
  return (
    <View style={styles.cardTitle}>
      <Icon name="phoneButton" color={colors.ink} size={24} />
      <Text style={[type.title, { color: colors.ink }]}>{title}</Text>
    </View>
  );
}

function Notice(props: { icon: 'warning' | 'info'; children: ReactNode }) {
  const { colors } = useTheme();
  const warning = props.icon === 'warning';
  return (
    <View style={[styles.notice, { backgroundColor: warning ? colors.waitSoft : colors.infoSoft }]}>
      <Icon name={props.icon} color={warning ? colors.wait : colors.info} size={18} />
      <Text style={[type.small, styles.grow, { color: warning ? colors.ink : colors.info }]}>
        {props.children}
      </Text>
    </View>
  );
}

function FoldedRow({ guide }: { guide: MakerGuide }) {
  const { colors } = useTheme();
  const [open, setOpen] = useState(false);
  return (
    <View>
      <Tappable
        shape="row"
        accessibilityRole="button"
        accessibilityLabel={guide.menuTitle}
        accessibilityState={{ expanded: open }}
        style={styles.foldHead}
        pressedStyle={{ backgroundColor: colors.edge }}
        onPress={() => setOpen(!open)}
      >
        <Text style={[type.body, styles.grow, { color: colors.ink }]}>{guide.menuTitle}</Text>
        <View style={open ? styles.flipped : undefined}>
          <Icon name="expand" color={colors.inkMuted} size={20} />
        </View>
      </Tappable>
      {open ? <Steps steps={guide.steps} /> : null}
    </View>
  );
}

function AndroidGuide(props: {
  readiness: LockStartReadiness;
  turnedOff: boolean;
  onSwitch: (value: boolean) => Promise<void>;
  onSwitchError: () => void;
  onOpenSettings: () => void;
  onFinishChecks: () => void;
}) {
  const { colors } = useTheme();
  const { readiness } = props;
  const guides = androidGuides(readiness.maker);
  const checksDone = readiness.mic === 'allowed' && readiness.cards;

  return (
    <>
      <Card>
        <SettingsRow
          title="Show Record in the app list"
          description="A second icon that records"
          right={
            <>
              <Image
                source={appIcon as unknown as ImageSourcePropType}
                style={styles.appIcon}
                accessibilityIgnoresInvertColors
              />
              <Toggle
                accessibilityLabel="Show Record in the app list"
                value={readiness.recordEntry === true}
                onChange={props.onSwitch}
                onError={props.onSwitchError}
              />
            </>
          }
        />
      </Card>
      {props.turnedOff ? (
        <Notice icon="warning">
          {readiness.maker === 'samsung' ? (
            <>
              Record is no longer in the app list. Your side key goes back to Samsung’s setting,
              usually <Text style={styles.bold}>Quick launch camera</Text>. Pick another app in
              Settings › Side button if you want.
            </>
          ) : (
            'Record is no longer in the app list. A shortcut that opened it has nothing to open now.'
          )}
        </Notice>
      ) : null}
      {checksDone ? null : (
        <Tappable accessibilityRole="link" onPress={props.onFinishChecks}>
          <Text style={[type.small, styles.link, { color: colors.info }]}>
            Finish the checks on Lock screen start first
          </Text>
        </Tappable>
      )}
      <SectionHeader label={guides.firstHeader} />
      <Card>
        <CardTitle title={guides.first.cardTitle} />
        <Steps steps={guides.first.steps} />
        <Divider />
        <View style={styles.footerRow}>
          <Text style={[type.small, styles.grow, { color: colors.inkMuted }]}>
            {guides.first.footer}
          </Text>
          <Button
            size="small"
            variant="secondary"
            label="Open Settings"
            onPress={props.onOpenSettings}
          />
        </View>
      </Card>
      <SectionHeader label="Other phones" />
      <Card>
        {guides.others.map((guide, index) => (
          <View key={guide.maker}>
            {index > 0 ? <Divider /> : null}
            <FoldedRow guide={guide} />
          </View>
        ))}
      </Card>
      <Text style={[type.small, styles.note, { color: colors.inkMuted }]}>
        Volume keys, headset buttons and the S Pen can&apos;t start a recording.
      </Text>
    </>
  );
}

function IphoneGuide({ readiness }: { readiness: LockStartReadiness }) {
  const { colors } = useTheme();
  const { actionButton, backTap, noActionButton } = iphoneGuide;
  return (
    <>
      {readiness.actionButton ? (
        <>
          <SectionHeader label="Action button" />
          <Card>
            <CardTitle title={actionButton.cardTitle} />
            <Steps steps={actionButton.steps} />
            <Divider />
            <View style={styles.footerRow}>
              <Rich text={actionButton.footer} style={styles.grow} />
            </View>
          </Card>
        </>
      ) : (
        <Card>
          <Text style={[type.body, styles.oneLine, { color: colors.ink }]}>{noActionButton}</Text>
        </Card>
      )}
      <SectionHeader label="Back Tap" />
      <Card>
        <Steps steps={backTap.steps} />
      </Card>
      <Notice icon="info">{backTap.note}</Notice>
    </>
  );
}

// The Buttons and shortcuts page: P16 on Android, P18 on iPhone. The platform comes from the readiness.
export function ButtonsScreen() {
  const { colors } = useTheme();
  const toast = useToast();
  const { lockStart } = useServices();
  const router = useRouter();
  const [readiness, setReadiness] = useState<LockStartReadiness | null>(null);
  const [turnedOff, setTurnedOff] = useState(false);

  const reload = useCallback(async () => setReadiness(await lockStart.readiness()), [lockStart]);
  useFocusEffect(
    useCallback(() => {
      void reload();
    }, [reload]),
  );

  const setRecordEntry = async (value: boolean) => {
    try {
      await lockStart.setRecordEntry(value);
      setTurnedOff(!value);
    } finally {
      // Whatever the native call did, the switch must show what the phone really has: the reload does that. It is
      // not awaited, so the Toggle has finished its own save and rollback before the real value reaches it.
      void reload();
    }
  };

  const openSettings = async () => {
    try {
      await lockStart.openButtonSettings();
    } catch {
      // D11: the steps stay on screen, so a failed Settings intent needs no message.
    }
  };

  const root = { flex: 1, backgroundColor: colors.ground };
  if (readiness === null) return <View testID={screenTestIds.buttons} style={root} />;

  return (
    <ScrollView
      style={{ backgroundColor: colors.ground }}
      contentContainerStyle={styles.content}
      testID={screenTestIds.buttons}
    >
      {readiness.platform === 'ios' ? (
        <IphoneGuide readiness={readiness} />
      ) : (
        <AndroidGuide
          readiness={readiness}
          turnedOff={turnedOff}
          onSwitch={setRecordEntry}
          onSwitchError={() => toast.show("Couldn't change this. Try again.", { tone: 'error' })}
          onOpenSettings={() => void openSettings()}
          onFinishChecks={() => router.push('/lock-screen-start')}
        />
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
  appIcon: { width: 32, height: 32, borderRadius: radius.control }, // P17: the launcher icon beside the switch
  grow: { flex: 1 },
  notice: {
    flexDirection: 'row',
    gap: space.m,
    padding: space.inset,
    borderRadius: radius.card,
    alignItems: 'flex-start',
  },
  link: { paddingHorizontal: space.xs, fontFamily: fonts.bold },
  note: { paddingHorizontal: space.xs },
  cardTitle: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.m,
    padding: space.l,
    paddingBottom: 0,
  },
  steps: { padding: space.l, gap: space.m },
  stepRow: { flexDirection: 'row', alignItems: 'flex-start', gap: space.m },
  badge: {
    width: 22,
    height: 22,
    borderRadius: 11,
    alignItems: 'center',
    justifyContent: 'center',
  }, // P17: the step number disc
  badgeText: { fontFamily: fonts.bold },
  bold: { fontFamily: fonts.bold },
  oneLine: { padding: space.l },
  footerRow: { flexDirection: 'row', alignItems: 'center', gap: space.m, padding: space.l },
  foldHead: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.m,
    paddingHorizontal: space.l,
    height: 48, // P17: the folded phone rows
  },
  flipped: { transform: [{ rotate: '180deg' }] },
});
