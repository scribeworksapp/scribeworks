import { useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { useServices } from '../../../services/ServicesProvider';
import { SettingsRow, Toggle, useTheme, useToast } from '../../../theme';
import { FivePointsSheet } from './FivePointsSheet';
import { AskedFirst, useImproveStore } from './improveStore';

export const improveRowTestIds = { row: 'improve-row' } as const;

const label = 'Help improve transcription';
export const improveSaveFailed = "Couldn't save that. Try again.";

// This phone's Upload audio setting, redrawn when it changes.
function useUploadAudio(): boolean {
  const { uploadSettings } = useServices();
  const [, rerender] = useState(0);
  useEffect(() => uploadSettings.subscribe(() => rerender((n) => n + 1)), [uploadSettings]);
  return uploadSettings.get().uploadAudio;
}

// P1, P3, P4 and P6: the account's Help improve transcription switch, in the wizard's Upload and privacy step and in
// Settings › Upload & storage. It reads the account's state from the server. Turning it on opens the five points, and
// only Turn on changes the account (P2). Hidden while the server's switch is off (W18).
export function ImproveRow({ divider }: { divider?: boolean }) {
  const { colors } = useTheme();
  const toast = useToast();
  const uploadAudio = useUploadAudio();
  const { store, view } = useImproveStore();
  const [asking, setAsking] = useState(false);
  const [busy, setBusy] = useState(false);

  if (!view || !view.shown) return null;

  const needsAudio = !view.joined && !uploadAudio;
  const noAudioOnServer = !view.joined && uploadAudio && !view.canJoin;
  const description = view.joined
    ? uploadAudio
      ? 'On for your account. Correct words on the web'
      : 'On for your account. This phone sends no audio'
    : needsAudio
      ? 'Needs Upload audio'
      : noAudioOnServer
        ? (view.needsAudioLabel ?? 'Needs a recording with its audio on this server')
        : 'Lets this server learn from your recordings';

  const turnOn = async () => {
    setBusy(true);
    try {
      await store.set(true);
      setAsking(false);
    } catch {
      toast.show(improveSaveFailed, { tone: 'error' });
    } finally {
      setBusy(false);
    }
  };

  return (
    <View
      testID={improveRowTestIds.row}
      style={divider ? [styles.divider, { borderColor: colors.edge }] : undefined}
    >
      <SettingsRow
        title={label}
        description={description}
        right={
          <Toggle
            accessibilityLabel={label}
            value={view.joined}
            disabled={needsAudio || noAudioOnServer}
            onChange={async (next) => {
              if (next) {
                setAsking(true);
                throw new AskedFirst();
              }
              await store.set(false);
            }}
            onError={(error) => {
              if (!(error instanceof AskedFirst)) toast.show(improveSaveFailed, { tone: 'error' });
            }}
          />
        }
      />
      <FivePointsSheet
        open={asking}
        busy={busy}
        onTurnOn={() => void turnOn()}
        onClose={() => !busy && setAsking(false)}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  divider: { borderTopWidth: StyleSheet.hairlineWidth },
});
