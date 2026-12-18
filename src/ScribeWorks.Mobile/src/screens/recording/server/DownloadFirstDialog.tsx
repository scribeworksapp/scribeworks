import { useEffect, useRef, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { useServices } from '../../../services/ServicesProvider';
import { serverTranscriptionTestIds } from '../../screenTestIds';
import { BottomSheet, Button, chromeText, space, type, useTheme } from '../../../theme';
import type { RecordingPage } from '../recordingPage';

// Shown when someone picks "Transcribe on this phone" and the phone's speech model is not downloaded yet (D14): it offers to
// download first, then queues the recording on the phone. Open while page.downloadFirst is true.
export function DownloadFirstDialog({ page }: { page: RecordingPage }) {
  const { colors } = useTheme();
  const { models } = useServices();
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState(0);
  const [failure, setFailure] = useState<string | null>(null);
  // Set on the first tap, so a second one before the button redraws starts no second download.
  const running = useRef(false);
  const abort = useRef<AbortController | null>(null);
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  const model = models.catalog().find((m) => m.id === models.selectedId());
  const name = model?.name ?? 'the speech model';

  const close = () => {
    abort.current?.abort();
    setFailure(null);
    page.setDownloadFirst(false);
  };

  const download = async () => {
    if (running.current) return;
    running.current = true;
    const control = new AbortController();
    abort.current = control;
    setBusy(true);
    setProgress(0);
    setFailure(null);
    try {
      const id = models.selectedId();
      await models.ensure(id, setProgress, control.signal);
      if (control.signal.aborted) return;
      page.setDownloadFirst(false);
      // The model is on the phone now, so this queues the recording instead of asking again.
      await page.transcribeOnPhone();
    } catch (error) {
      if (!control.signal.aborted && mounted.current) {
        setFailure(
          `The download didn't finish${error instanceof Error && error.message ? `: ${error.message}` : ''}. Check the connection and try again.`,
        );
      }
    } finally {
      running.current = false;
      abort.current = null;
      if (mounted.current) setBusy(false);
    }
  };

  return (
    <BottomSheet
      open={page.downloadFirst}
      onClose={close}
      title={`Download ${name} first?`}
      testID={serverTranscriptionTestIds.downloadFirstDialog}
    >
      <View style={styles.body}>
        <Text {...chromeText} style={[type.body, { color: colors.inkMuted }]}>
          {`${model ? `${model.sizeLabel}. ` : ''}The transcript starts when it's downloaded.`}
        </Text>
        {busy ? (
          <Text {...chromeText} style={[type.small, { color: colors.inkMuted }]}>
            {`Downloading ${Math.round(progress * 100)}%`}
          </Text>
        ) : null}
        {failure ? (
          <Text
            accessibilityRole="alert"
            accessibilityLiveRegion="polite"
            style={[type.body, { color: colors.danger }]}
          >
            {failure}
          </Text>
        ) : null}
        <View style={styles.buttons}>
          <Button
            variant="primary"
            label="Download and transcribe"
            busy={busy}
            onPress={() => void download()}
            testID="download-first-go"
          />
          <Button variant="quiet" label="Cancel" onPress={close} testID="download-first-cancel" />
        </View>
      </View>
    </BottomSheet>
  );
}

const styles = StyleSheet.create({
  body: { paddingHorizontal: space.edge, gap: space.m },
  buttons: { gap: space.s, paddingTop: space.s },
});
