import { StyleSheet, Text, View } from 'react-native';
import { useServerTranscription } from '../../serverTranscription/useServerTranscription';
import { fonts, Icon, radius, space, type, useTheme } from '../../theme';

const toServer = [
  'Transcripts',
  'Audio, if on below',
  'Title, time, speakers',
  'Phone and app details',
];
const staysHere = ['Speech model', 'Transcribing', 'Audio, if off below'];
// While the server transcribes, the audio always goes to it and the phone keeps nothing else back.
const toServerTranscribing = [
  'Audio, to be transcribed',
  'Title, time, speakers',
  'Phone and app details',
];
const staysHereTranscribing = ['Nothing else.'];

export const whatLeavesTestIds = {
  panel: 'what-leaves-panel',
  cloudNotice: 'what-leaves-cloud',
} as const;

function Column({
  label,
  icon,
  items,
  note,
  background,
  bordered,
}: {
  label: string;
  icon: 'cloud' | 'phone';
  items: readonly string[];
  note?: string;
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
      {note ? <Text style={[type.small, { color: colors.inkMuted }]}>{note}</Text> : null}
    </View>
  );
}

// What goes to the server and what stays on the phone, then where clean-up and summaries run. The Upload step and the
// "What leaves this phone" sheet both draw it. While the server transcribes, the lists change, and a cloud model adds
// the provider the server sends the audio on to.
export function WhatLeavesPanel() {
  const { colors } = useTheme();
  const { inEffect, chosen } = useServerTranscription();
  const cloud = inEffect && chosen?.where === 'cloud' ? chosen : null;
  return (
    <View style={styles.root} testID={whatLeavesTestIds.panel}>
      <View style={styles.columns}>
        <Column
          label="To your server"
          icon="cloud"
          items={inEffect ? toServerTranscribing : toServer}
          background={colors.infoSoft}
          bordered={false}
        />
        <Column
          label="Stays here"
          icon="phone"
          items={inEffect ? staysHereTranscribing : staysHere}
          note={inEffect ? 'Transcribing happens on your server' : undefined}
          background={colors.panel}
          bordered
        />
      </View>
      {cloud ? (
        <Text
          testID={whatLeavesTestIds.cloudNotice}
          style={[
            type.small,
            styles.notice,
            { backgroundColor: colors.waitSoft, color: colors.wait },
          ]}
        >
          {`Your server sends the audio to ${cloud.providerName ?? 'a cloud provider'}${
            cloud.providerHost ? ` (${cloud.providerHost})` : ''
          }${cloud.passesOn ? ', which passes it to the company that runs the model,' : ''} to be transcribed, because you picked a cloud model.`}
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
  notice: { borderRadius: radius.card, paddingHorizontal: space.m, paddingVertical: space.s },
  label: { flexDirection: 'row', alignItems: 'center', gap: space.s },
});
