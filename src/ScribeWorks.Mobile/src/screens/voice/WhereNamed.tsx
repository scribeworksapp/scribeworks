import type { FC } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import type { SharedVoiceView } from '../../core/voice/types';
import { chromeText, radius, space, Tappable, type, useTheme } from '../../theme';
import { VoiceNotice } from './VoiceNotice';

export interface WhereNamedProps {
  shared: SharedVoiceView;
  // Everyone's recordings was pressed while it isn't the choice.
  onEveryone(): void;
  // My recordings only was pressed while it isn't the choice.
  onOwnOnly(): void;
}

const newerApp = 'This needs a newer version of the app.';

// P1's choice: My recordings only or Everyone's recordings, as radio buttons. A paused choice stays picked and can still
// be taken back (W8b); needs_consent shows My recordings only until the person signs again.
export const WhereNamed: FC<WhereNamedProps> = ({ shared, onEveryone, onOwnOnly }) => {
  const { colors } = useTheme();
  const unknown = shared.state === 'unknown';
  const everyone = shared.state === 'everyone' || shared.state === 'paused';

  const choice = (label: string, detail: string, selected: boolean, onPress: () => void) => (
    <Tappable
      shape="row"
      accessibilityRole="radio"
      accessibilityLabel={label}
      accessibilityState={{ selected, disabled: unknown }}
      disabled={unknown}
      haptic="selection"
      onPress={selected ? undefined : onPress}
      style={styles.choice}
    >
      <View style={styles.text}>
        <Text style={[type.body, { color: colors.ink }]}>{label}</Text>
        <Text style={[type.small, { color: colors.inkMuted }]}>{detail}</Text>
      </View>
      <View
        style={[styles.radio, { borderColor: selected ? colors.signalText : colors.edgeStrong }]}
      >
        {selected ? <View style={[styles.dot, { backgroundColor: colors.signalText }]} /> : null}
      </View>
    </Tappable>
  );

  return (
    <>
      <Text
        {...chromeText}
        accessibilityRole="header"
        style={[type.caption, styles.section, { color: colors.inkMuted }]}
      >
        Where you're named
      </Text>
      {shared.noticeLabel && (shared.state === 'paused' || shared.state === 'needs_consent') ? (
        <VoiceNotice
          tone="wait"
          icon={shared.state === 'paused' ? 'lock' : 'warning'}
          title={shared.noticeLabel}
          testID="shared-notice"
        />
      ) : null}
      <View
        accessibilityRole="radiogroup"
        style={[styles.card, { backgroundColor: colors.panel, borderColor: colors.edge }]}
      >
        {choice('My recordings only', shared.ownLabel, !unknown && !everyone, onOwnOnly)}
        <View style={{ borderTopWidth: 1, borderTopColor: colors.edge }}>
          {choice("Everyone's recordings", shared.everyoneLabel, !unknown && everyone, onEveryone)}
        </View>
      </View>
      {unknown ? (
        <Text style={[type.small, styles.note, { color: colors.inkMuted }]}>{newerApp}</Text>
      ) : null}
    </>
  );
};

const styles = StyleSheet.create({
  section: { paddingHorizontal: space.xs, paddingTop: space.s, textTransform: 'uppercase' },
  note: { paddingHorizontal: space.xs },
  card: { borderWidth: 1, borderRadius: radius.card, overflow: 'hidden' },
  choice: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.m,
    paddingHorizontal: space.edge,
    paddingVertical: space.m,
    minHeight: 64,
  },
  text: { flex: 1 },
  radio: {
    width: 24,
    height: 24,
    borderRadius: 12,
    borderWidth: 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  dot: { width: 12, height: 12, borderRadius: 6 },
});
