import { StyleSheet, View } from 'react-native';
import { SettingsAnchor } from '../../../../settings/SettingsAnchor';
import { SettingsRow, Toggle, useToast } from '../../../../theme';
import { useServices } from '../../../../services/ServicesProvider';
import { offFallback, switchDescription, switchHint, switchTitle } from './serverModelText';

export const serverSwitchTestId = 'server-transcription-switch';
export const serverSaveFailed = "Couldn't save that. Try again.";

interface Props {
  // The setting, as the person left it.
  on: boolean;
  // The admin's text when the server doesn't offer it: the switch is then greyed and shows off, while the setting is kept.
  offLabel?: string | null;
  offered: boolean;
}

export function ServerSwitchRow({ on, offered, offLabel }: Props) {
  const { serverTranscriptionSettings } = useServices();
  const toast = useToast();
  return (
    <SettingsAnchor rowId="server-transcription.on">
      <View style={offered ? undefined : styles.greyed}>
        <SettingsRow
          title={switchTitle}
          description={offered ? switchDescription : (offLabel ?? offFallback)}
          wrapDescription
          right={
            <Toggle
              testID={serverSwitchTestId}
              accessibilityLabel={switchTitle}
              accessibilityHint={offered ? switchHint : (offLabel ?? offFallback)}
              value={offered && on}
              disabled={!offered}
              onChange={(next) => serverTranscriptionSettings.set({ on: next })}
              onError={() => toast.show(serverSaveFailed, { tone: 'error' })}
            />
          }
        />
      </View>
    </SettingsAnchor>
  );
}

const styles = StyleSheet.create({
  // The words of a row that can't be used are lighter too, as the switch is.
  greyed: { opacity: 0.75 },
});
