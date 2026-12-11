/* eslint-disable scribeworks/no-raw-pressable, scribeworks/no-raw-font-size -- SCR-1133: removed when this file is brought into line */
import { useFocusEffect, useRouter } from 'expo-router';
import { useCallback, useState, type ReactNode } from 'react';
import {
  Image,
  type ImageSourcePropType,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  View,
} from 'react-native';
import type { LockStartReadiness } from '../../core/recorder/LockStartSetup';
import {
  androidGuides,
  iphoneGuide,
  type GuideText,
  type MakerGuide,
} from '../../core/recorder/phoneShortcuts';
import { useServices } from '../../services/ServicesProvider';
import { fonts, Icon, useTheme } from '../../theme';
import appIcon from '../../../assets/app-icon-1024.png';
import { screenTestIds } from '../screenTestIds';

type Colors = ReturnType<typeof useTheme>['colors'];

function Header({ children, colors }: { children: string; colors: Colors }) {
  return <Text style={[styles.header, { color: colors.inkMuted }]}>{children}</Text>;
}

function Card({ children, colors }: { children: ReactNode; colors: Colors }) {
  return (
    <View style={[styles.card, { backgroundColor: colors.panel, borderColor: colors.edge }]}>
      {children}
    </View>
  );
}

function Rich({ text, colors, style }: { text: GuideText; colors: Colors; style?: object }) {
  return (
    <Text style={[styles.step, { color: colors.ink }, style]}>
      {text.map((segment, index) => (
        <Text key={index} style={segment.bold ? styles.bold : undefined}>
          {segment.text}
        </Text>
      ))}
    </Text>
  );
}

function StepRow({ number, text, colors }: { number: number; text: GuideText; colors: Colors }) {
  return (
    <View style={styles.stepRow}>
      <View style={[styles.badge, { backgroundColor: colors.edge }]}>
        <Text style={[styles.badgeText, { color: colors.ink }]}>{number}</Text>
      </View>
      <Rich text={text} colors={colors} style={styles.grow} />
    </View>
  );
}

function Steps({ steps, colors }: { steps: GuideText[]; colors: Colors }) {
  return (
    <View style={styles.steps}>
      {steps.map((step, index) => (
        <StepRow key={index} number={index + 1} text={step} colors={colors} />
      ))}
    </View>
  );
}

function CardTitle({ title, colors }: { title: string; colors: Colors }) {
  return (
    <View style={styles.cardTitle}>
      <Icon name="phoneButton" color={colors.ink} size={24} />
      <Text style={[styles.title, { color: colors.ink }]}>{title}</Text>
    </View>
  );
}

function Notice(props: { icon: 'warning' | 'info'; children: ReactNode; colors: Colors }) {
  const { colors } = props;
  const warning = props.icon === 'warning';
  return (
    <View style={[styles.notice, { backgroundColor: warning ? colors.waitSoft : colors.infoSoft }]}>
      <Icon name={props.icon} color={warning ? colors.wait : colors.info} size={22} />
      <Text style={[styles.noticeText, { color: warning ? colors.ink : colors.info }]}>
        {props.children}
      </Text>
    </View>
  );
}

function FoldedRow({ guide, colors }: { guide: MakerGuide; colors: Colors }) {
  const [open, setOpen] = useState(false);
  return (
    <View style={[styles.foldRow, { borderColor: colors.edge }]}>
      <Pressable
        accessibilityRole="button"
        accessibilityState={{ expanded: open }}
        style={styles.foldHead}
        onPress={() => setOpen(!open)}
      >
        <Text style={[styles.title, styles.grow, { color: colors.ink }]}>{guide.menuTitle}</Text>
        <View style={open ? styles.flipped : undefined}>
          <Icon name="expand" color={colors.inkMuted} size={24} />
        </View>
      </Pressable>
      {open ? <Steps steps={guide.steps} colors={colors} /> : null}
    </View>
  );
}

function AndroidGuide(props: {
  readiness: LockStartReadiness;
  turnedOff: boolean;
  onSwitch: (value: boolean) => void;
  onOpenSettings: () => void;
  onFinishChecks: () => void;
  colors: Colors;
  dark: boolean;
}) {
  const { readiness, colors } = props;
  const guides = androidGuides(readiness.maker);
  const checksDone = readiness.mic === 'allowed' && readiness.cards;
  const track = { false: colors.edge, true: colors.ok };
  const on = readiness.recordEntry === true;
  const thumb = on || !props.dark ? '#ffffff' : colors.edgeStrong;

  return (
    <>
      <Card colors={colors}>
        <View style={styles.switchRow}>
          <View style={styles.iconWrap}>
            <Image
              source={appIcon as unknown as ImageSourcePropType}
              style={styles.appIcon}
              accessibilityIgnoresInvertColors
            />
            <View style={styles.dotBadge}>
              <View style={[styles.dot, { backgroundColor: colors.danger }]} />
            </View>
          </View>
          <View style={styles.grow}>
            <Text style={[styles.title, { color: colors.ink }]}>Show Record in the app list</Text>
            <Text style={[styles.desc, { color: colors.inkMuted }]}>
              A second icon that records
            </Text>
          </View>
          <Switch
            accessibilityLabel="Show Record in the app list"
            value={on}
            trackColor={track}
            thumbColor={thumb}
            onValueChange={props.onSwitch}
          />
        </View>
      </Card>
      {props.turnedOff ? (
        <Notice icon="warning" colors={colors}>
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
        <Pressable accessibilityRole="link" onPress={props.onFinishChecks}>
          <Text style={[styles.link, { color: colors.info }]}>
            Finish the checks on Lock screen start first
          </Text>
        </Pressable>
      )}
      <Header colors={colors}>{guides.firstHeader}</Header>
      <Card colors={colors}>
        <CardTitle title={guides.first.cardTitle} colors={colors} />
        <Steps steps={guides.first.steps} colors={colors} />
        <View style={[styles.divider, { backgroundColor: colors.edge }]} />
        <View style={styles.footerRow}>
          <Text style={[styles.desc, styles.grow, { color: colors.inkMuted }]}>
            {guides.first.footer}
          </Text>
          <Pressable
            accessibilityRole="button"
            style={[styles.outlined, { borderColor: colors.edgeStrong }]}
            onPress={props.onOpenSettings}
          >
            <Text style={[styles.buttonText, { color: colors.ink }]}>Open Settings</Text>
          </Pressable>
        </View>
      </Card>
      <Header colors={colors}>OTHER PHONES</Header>
      <Card colors={colors}>
        {guides.others.map((guide) => (
          <FoldedRow key={guide.maker} guide={guide} colors={colors} />
        ))}
      </Card>
      <Text style={[styles.desc, { color: colors.inkMuted }]}>
        Volume keys, headset buttons and the S Pen can&apos;t start a recording.
      </Text>
    </>
  );
}

function IphoneGuide({ readiness, colors }: { readiness: LockStartReadiness; colors: Colors }) {
  const { actionButton, backTap, noActionButton } = iphoneGuide;
  return (
    <>
      {readiness.actionButton ? (
        <>
          <Header colors={colors}>ACTION BUTTON</Header>
          <Card colors={colors}>
            <CardTitle title={actionButton.cardTitle} colors={colors} />
            <Steps steps={actionButton.steps} colors={colors} />
            <View style={[styles.divider, { backgroundColor: colors.edge }]} />
            <View style={styles.footerRow}>
              <Rich text={actionButton.footer} colors={colors} style={styles.grow} />
            </View>
          </Card>
        </>
      ) : (
        <Card colors={colors}>
          <Text style={[styles.step, styles.oneLine, { color: colors.ink }]}>{noActionButton}</Text>
        </Card>
      )}
      <Header colors={colors}>BACK TAP</Header>
      <Card colors={colors}>
        <Steps steps={backTap.steps} colors={colors} />
      </Card>
      <Notice icon="info" colors={colors}>
        {backTap.note}
      </Notice>
    </>
  );
}

// The Buttons and shortcuts page: P16 on Android, P18 on iPhone. The platform comes from the readiness.
export function ButtonsScreen() {
  const { colors, scheme } = useTheme();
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
    } catch {
      // The native call failed, so the switch must show what the phone really has: the reload below does that.
    }
    await reload();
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
        <IphoneGuide readiness={readiness} colors={colors} />
      ) : (
        <AndroidGuide
          readiness={readiness}
          turnedOff={turnedOff}
          dark={scheme === 'dark'}
          colors={colors}
          onSwitch={(value) => void setRecordEntry(value)}
          onOpenSettings={() => void openSettings()}
          onFinishChecks={() => router.push('/lock-screen-start')}
        />
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  content: { padding: 16, gap: 16 },
  card: { borderWidth: 1, borderRadius: 20, overflow: 'hidden' },
  switchRow: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 20 },
  iconWrap: { width: 48, height: 48 },
  appIcon: { width: 48, height: 48, borderRadius: 12 },
  dotBadge: {
    position: 'absolute',
    right: -4,
    bottom: -4,
    width: 20,
    height: 20,
    borderRadius: 10,
    backgroundColor: '#ffffff',
    alignItems: 'center',
    justifyContent: 'center',
  },
  dot: { width: 10, height: 10, borderRadius: 5 },
  grow: { flex: 1 },
  title: { fontFamily: fonts.bold, fontSize: 18 },
  desc: { fontFamily: fonts.regular, fontSize: 16 },
  header: { fontFamily: fonts.bold, fontSize: 14, letterSpacing: 1, paddingHorizontal: 4 },
  notice: {
    flexDirection: 'row',
    gap: 12,
    padding: 16,
    borderRadius: 20,
    alignItems: 'flex-start',
  },
  noticeText: { flex: 1, fontFamily: fonts.regular, fontSize: 18 },
  link: { fontFamily: fonts.bold, fontSize: 16, paddingHorizontal: 4 },
  cardTitle: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 20, paddingBottom: 0 },
  steps: { padding: 20, gap: 12 },
  stepRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 12 },
  badge: {
    width: 28,
    height: 28,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  badgeText: { fontFamily: fonts.bold, fontSize: 16 },
  step: { fontFamily: fonts.regular, fontSize: 18 },
  bold: { fontFamily: fonts.bold },
  oneLine: { padding: 20 },
  divider: { height: 1 },
  footerRow: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 20 },
  outlined: { borderWidth: 1, borderRadius: 12, paddingHorizontal: 16, paddingVertical: 10 },
  buttonText: { fontFamily: fonts.bold, fontSize: 18 },
  foldRow: { borderBottomWidth: 1 },
  foldHead: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 20 },
  flipped: { transform: [{ rotate: '180deg' }] },
});
