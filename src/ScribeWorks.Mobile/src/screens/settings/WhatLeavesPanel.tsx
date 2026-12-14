import { StyleSheet, Text, View } from 'react-native';
import { fonts, Icon, radius, space, type, useTheme } from '../../theme';

const toServer = [
  'Transcripts',
  'Audio, if on below',
  'Title, time, speakers',
  'Phone and app details',
];
const staysHere = ['Speech model', 'Transcribing', 'Audio, if off below'];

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

// P5: what goes to the server and what stays on the phone, then where clean-up and summaries run. The Upload step and
// the "What leaves this phone" sheet both draw it.
export function WhatLeavesPanel() {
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
          items={staysHere}
          background={colors.panel}
          bordered
        />
      </View>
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
