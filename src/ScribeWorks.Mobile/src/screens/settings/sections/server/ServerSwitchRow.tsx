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
    </SettingsAnchor>
  );
}
