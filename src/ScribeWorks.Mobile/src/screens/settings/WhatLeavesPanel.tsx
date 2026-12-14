import { StyleSheet, Text, View } from 'react-native';
import { fonts, Icon, radius, space, type, useTheme } from '../../theme';
import { useModelChoices } from './sections/models/useModelChoices';

const toServer = ['Transcripts', 'Audio, if on below', 'Title, time, speakers'];
const staysHere = ['Speech model', 'Transcribing', 'Audio, if off below'];
const staysHereWithOpenRouter = ['Your OpenRouter key'];

export const whatLeavesTestIds = { panel: 'what-leaves-panel' } as const;

function Column({
  label,
  icon,
  items,
  background,
  bordered,
}: {
  label: string;
  icon: 'cloud' | 'phone';
  items: readonly string[];
  background: string;
  bordered: boolean;
}) {
  const { colors } = useTheme();
  return (
    <View
      style={[
        styles.column,
        { backgroundColor: background },
        bordered ? { borderColor: colors.edge, borderWidth: 1 } : null,
      ]}
    >
      <View style={styles.label}>
        <Icon name={icon} color={colors.ink} size={16} />
        <Text style={[type.small, { color: colors.ink, fontFamily: fonts.semibold }]}>{label}</Text>
      </View>
      {items.map((item) => (
        <Text key={item} style={[type.small, { color: colors.inkMuted }]}>
          {`• ${item}`}
        </Text>
      ))}
    </View>
  );
}

// Whether the selected speech model sends audio to OpenRouter. Read where the panel is placed, not inside it: a bottom
// sheet draws its content outside the services provider, where this would see a store with no cloud model.
export function useOpenRouterSelected(): boolean {
  const { selected } = useModelChoices();
  return selected.engine === 'openrouter';
}

// P5: what goes to the server and what stays on the phone, then where clean-up and summaries run. The Upload step and
// the "What leaves this phone" sheet both draw it.
export function WhatLeavesPanel({ openRouter }: { openRouter: boolean }) {
  const { colors } = useTheme();
  return (
    <View style={styles.root} testID={whatLeavesTestIds.panel}>
      <View style={styles.columns}>
        <Column
          label="To your server"
          icon="cloud"
          items={toServer}
          background={colors.infoSoft}
          bordered={false}
        />
        <Column
          label="Stays here"
          icon="phone"
          items={openRouter ? staysHereWithOpenRouter : staysHere}
          background={colors.panel}
          bordered
        />
      </View>
      {openRouter ? (
        <Text style={[type.meta, { color: colors.ink }]} testID="what-leaves-openrouter">
          Your speech model is on OpenRouter, so each recording's audio also goes to OpenRouter and
          the speech host it picks, to be transcribed. That happens whatever Upload audio says.
        </Text>
      ) : null}
      <Text style={[type.meta, { color: colors.inkMuted }]}>
        Clean-up and summaries run on your server, using the AI provider your admin picked. That may
        be a cloud service. Nothing is sent to ScribeWorks.
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { gap: space.m },
  columns: { flexDirection: 'row', gap: space.s },
  column: { flex: 1, borderRadius: radius.card, padding: space.m, gap: space.xs },
  label: { flexDirection: 'row', alignItems: 'center', gap: space.s },
});
