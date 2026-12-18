import { useSyncExternalStore } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { useServerTranscription } from '../../../serverTranscription/useServerTranscription';
import { useTranscriptionOptions } from '../../../serverTranscription/useTranscriptionOptions';
import { useServices } from '../../../services/ServicesProvider';
import type { SearchEntry, SectionModule } from '../../../settings/types';
import { radius, space, type, useTheme } from '../../../theme';
import { settingsSectionTestIds } from '../../screenTestIds';
import { ServerModelRow } from './server/ServerModelRow';
import { ServerSwitchRow } from './server/ServerSwitchRow';
import { audioNote, switchDescription, switchTitle } from './server/serverModelText';

// Settings › Languages & transcription: the "Transcribe on your server" switch, and with it on the model a recording gets and
// where its audio goes. The switch greys out when the server stops offering it, and the person's choice is kept.
export function ServerTranscriptionSection() {
  const { colors } = useTheme();
  const { options, setting, chosen, active } = useServerTranscription();
  // Not offered: greyed with the admin's words. Not heard from yet: the person's own setting, with no claim about models.
  const offered = options === null || options.shown;
  return (
    <View style={styles.stack} testID={settingsSectionTestIds.serverTranscription}>
      <View style={[styles.card, { backgroundColor: colors.panel, borderColor: colors.edge }]}>
        <ServerSwitchRow on={setting.on} offered={offered} offLabel={options?.offLabel} />
        {active && options ? (
          <View style={[styles.divider, { borderColor: colors.edge }]}>
            <ServerModelRow options={options} picked={setting.model} chosen={chosen} />
          </View>
        ) : null}
      </View>
      {active && options && chosen ? (
        <Text style={[type.small, styles.note, { color: colors.inkMuted }]}>
          {audioNote(options, chosen)}
        </Text>
      ) : null}
    </View>
  );
}

// Hidden unless the server offers it to this person, or this person already has it on (so they can see why it is greyed, or
// turn it off while the server hasn't answered).
export function useServerTranscriptionVisible(): boolean {
  const { serverTranscriptionSettings } = useServices();
  const options = useTranscriptionOptions();
  const on = useSyncExternalStore(
    serverTranscriptionSettings.subscribe,
    () => serverTranscriptionSettings.get().on,
  );
  return options?.shown === true || on;
}

const search: readonly SearchEntry[] = [
  {
    rowId: 'server-transcription.on',
    title: switchTitle,
    description: switchDescription,
    keywords: ['server', 'transcription', 'model', 'cloud'],
  },
];

export const section: SectionModule = {
  Component: ServerTranscriptionSection,
  search,
  useVisible: useServerTranscriptionVisible,
};

const styles = StyleSheet.create({
  stack: { gap: space.m },
  card: { borderWidth: 1, borderRadius: radius.card, overflow: 'hidden' },
  divider: { borderTopWidth: 1 },
  note: { paddingHorizontal: space.s },
});
