import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import { useSyncExternalStore } from 'react';
import { Image, type ImageSourcePropType, StyleSheet, Text, View } from 'react-native';
import appIcon from '../../../assets/app-icon-1024.png';
import { useServices } from '../../services/ServicesProvider';
import { radius, space, type, useTheme } from '../../theme';
import type { StepBodyProps } from '../stepTypes';
import { WizardFrame } from '../WizardFrame';

type Glyph = React.ComponentProps<typeof MaterialCommunityIcons>['name'];

// The four choices the wizard walks through (P1).
const choices: { glyph: Glyph; title: string; note: string }[] = [
  { glyph: 'earth', title: 'Languages', note: 'So the transcript gets them right' },
  { glyph: 'microphone-outline', title: 'Permissions', note: 'Microphone and notifications' },
  { glyph: 'tray-arrow-up', title: 'Upload and privacy', note: 'What leaves this phone' },
  { glyph: 'check', title: 'A test recording', note: '30 seconds, to see it work' },
];

function hostOf(serverUrl: string): string {
  try {
    return new URL(serverUrl).host;
  } catch {
    return serverUrl;
  }
}

// P1: the first step of the first-run wizard. "Not now" stops setup here, so the card lists the core steps (D2).
export function WelcomeStep({ progress, next, close }: StepBodyProps) {
  const { session, setup } = useServices();
  const { colors } = useTheme();
  const current = useSyncExternalStore(session.subscribe, session.get);
  const first = current?.me.name?.split(' ')[0];
  const host = current ? hostOf(current.serverUrl) : null;
  const notNow = () => {
    void setup.stop('welcome').then(close);
  };
  return (
    <WizardFrame
      testID="step-welcome"
      progress={progress}
      heading={first ? `Welcome, ${first}` : 'Welcome'}
      primary={{ label: 'Set up', onPress: next }}
      secondary={{ label: 'Not now', onPress: notNow }}
      onClose={close}
    >
      <Image
        source={appIcon as unknown as ImageSourcePropType}
        style={styles.mark}
        accessibilityIgnoresInvertColors
      />
      <Text style={[type.body, { color: colors.inkMuted }]}>
        Record on this phone or a voice recorder. ScribeWorks writes the transcript, tidies it up
        and summarises it on your server
        {host ? (
          <>
            , <Text style={{ fontFamily: type.title.fontFamily, color: colors.ink }}>{host}</Text>
          </>
        ) : null}
        .
      </Text>
      <Text style={[type.body, { color: colors.inkMuted }]}>
        Four quick choices, each with a good one already picked. You can change any of them later in
        Settings.
      </Text>
      <View style={styles.list}>
        {choices.map((c) => (
          <View key={c.title} style={styles.item}>
            <View
              style={[styles.glyph, { backgroundColor: colors.panel, borderColor: colors.edge }]}
            >
              <MaterialCommunityIcons
                name={c.glyph}
                size={18}
                color={colors.ink}
                accessibilityElementsHidden
                importantForAccessibility="no"
              />
            </View>
            <View style={styles.text}>
              <Text style={[type.body, { color: colors.ink, fontFamily: type.title.fontFamily }]}>
                {c.title}
              </Text>
              <Text style={[type.small, { color: colors.inkMuted }]}>{c.note}</Text>
            </View>
          </View>
        ))}
      </View>
    </WizardFrame>
  );
}

const styles = StyleSheet.create({
  mark: { width: 52, height: 52, borderRadius: radius.card, marginTop: space.m },
  list: { gap: space.m, marginTop: space.s },
  item: { flexDirection: 'row', alignItems: 'center', gap: space.m },
  glyph: {
    width: 32,
    height: 32,
    borderRadius: radius.control,
    borderWidth: StyleSheet.hairlineWidth,
    alignItems: 'center',
    justifyContent: 'center',
  },
  text: { flex: 1 },
});
