import { useEffect, useRef, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { serverTranscriptionTestIds } from '../../screenTestIds';
import { BottomSheet, Button, chromeText, space, type, useTheme } from '../../../theme';
import { useModelStore } from '../../settings/sections/modelControls';
import type { RecordingPage } from '../recordingPage';

// Shown when someone picks "Transcribe on this phone" and the phone's speech model is not downloaded yet (D14): it offers to
// download first, then queues the recording on the phone. Open while page.downloadFirst is true.
export function DownloadFirstDialog({ page }: { page: RecordingPage }) {
  const { colors } = useTheme();
  const models = useModelStore();
  // The model on its way. Settings can pick another one meanwhile.
  const [downloading, setDownloading] = useState<string | null>(null);
  const [failure, setFailure] = useState<string | null>(null);
  // The download this dialog waits for. Set on the first tap, so a second one before the button redraws starts nothing.
  const waiting = useRef<AbortController | null>(null);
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
    waiting.current?.abort();
    // A download started in Settings goes on without this dialog, so nothing here waits for it any more.
    waiting.current = null;
    setDownloading(null);
    setFailure(null);
    page.setDownloadFirst(false);
  };

  const download = async () => {
    if (waiting.current) return;
    const control = new AbortController();
    waiting.current = control;
    const id = models.selectedId();
    setDownloading(id);
    setFailure(null);
    try {
      await models.ensure(id, () => undefined, control.signal);
      if (control.signal.aborted) return;
      page.setDownloadFirst(false);
      await page.transcribeDownloaded();
    } catch (error) {
      if (!control.signal.aborted && mounted.current) {
        setFailure(
          `The download didn't finish${error instanceof Error && error.message ? `: ${error.message}` : ''}. Check the connection and try again.`,
        );
      }
    } finally {
      if (waiting.current === control) {
        waiting.current = null;
        if (mounted.current) setDownloading(null);
      }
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
        {downloading ? (
          <Text {...chromeText} style={[type.small, { color: colors.inkMuted }]}>
            {`Downloading ${Math.round((models.state(downloading).progress ?? 0) * 100)}%`}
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
            busy={downloading !== null}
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
