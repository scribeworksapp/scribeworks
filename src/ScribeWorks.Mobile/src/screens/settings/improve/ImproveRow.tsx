import { useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { useServices } from '../../../services/ServicesProvider';
import { SettingsRow, Toggle, useTheme, useToast } from '../../../theme';
import { FivePointsSheet } from './FivePointsSheet';
import { TurnOffImproveSheet } from './TurnOffImproveSheet';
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
// only Turn on changes the account (P2); turning it off asks first too (W3, D27). Hidden while the server's switch is off (W18).
export function ImproveRow({ divider }: { divider?: boolean }) {
  const { colors } = useTheme();
  const toast = useToast();
  const uploadAudio = useUploadAudio();
  const { store, view } = useImproveStore();
  const [asking, setAsking] = useState<'on' | 'off' | null>(null);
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
        ? (view.needsAudioLabel ?? undefined)
        : 'Lets this server learn from your recordings';

  const save = async (joined: boolean) => {
    setBusy(true);
    try {
      await store.set(joined);
      setAsking(null);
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
              setAsking(next ? 'on' : 'off');
              throw new AskedFirst();
            }}
            onError={(error) => {
              if (!(error instanceof AskedFirst)) toast.show(improveSaveFailed, { tone: 'error' });
            }}
          />
        }
      />
      <FivePointsSheet
        open={asking === 'on'}
        busy={busy}
        onTurnOn={() => void save(true)}
        onClose={() => !busy && setAsking(null)}
      />
      <TurnOffImproveSheet
        open={asking === 'off'}
        busy={busy}
        onTurnOff={() => void save(false)}
        onKeep={() => !busy && setAsking(null)}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  divider: { borderTopWidth: StyleSheet.hairlineWidth },
});
