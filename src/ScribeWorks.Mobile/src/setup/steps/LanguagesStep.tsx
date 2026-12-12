import { useEffect, useMemo, useRef, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { useModelDownload } from '../../screens/settings/sections/SpeechModelSection';
import { useModelStore } from '../../screens/settings/sections/modelControls';
import { useServices } from '../../services/ServicesProvider';
import type { StepContext } from '../../settings/types';
import { radius, SettingsRow, Toggle, useTheme } from '../../theme';
import { networkAllowed } from '../../upload/deviceEdges';
import { phoneLanguage } from '../bestModel';
import type { StepBodyProps } from '../stepTypes';
import { StepSection } from '../StepSection';
import { WizardFrame } from '../WizardFrame';

// P2: the Languages and Speech model sections, then "Download now". Next starts the download when the switch is on
// and the network allows it; otherwise the Finish setting up card offers it later.
export function LanguagesStep({ mode, progress, next, skip, close }: StepBodyProps) {
  const { colors } = useTheme();
  const { uploadSettings } = useServices();
  const models = useModelStore();
  const { download } = useModelDownload();
  const [downloadNow, setDownloadNow] = useState(true);
  const step = useMemo<StepContext>(
    () => ({ mode, next, setPrimary: () => undefined }),
    [mode, next],
  );

  // First run: a phone set to a language Whisper has starts on it (D16). Skip puts Detect back unless it was changed.
  const prePicked = useRef<string | null>(null);
  useEffect(() => {
    if (mode !== 'first' || models.language() !== 'detect') return;
    const code = phoneLanguage(Intl.DateTimeFormat().resolvedOptions().locale);
    if (!code) return;
    prePicked.current = code;
    void models.setLanguage(code);
  }, [mode, models]);

  const selectedId = models.selectedId();
  const status = models.state(selectedId).status;
  const useMobileData = uploadSettings.get().useMobileData;

  const onNext = async () => {
    if (downloadNow && (status === 'missing' || status === 'failed')) {
      if (await networkAllowed(useMobileData)) download(selectedId);
    }
    next();
  };
  const onSkip = () => {
    if (prePicked.current !== null && models.language() === prePicked.current) {
      void models.setLanguage('detect');
    }
    skip();
  };

  return (
    <WizardFrame
      testID="step-languages"
      progress={progress}
      eyebrow="Languages"
      heading={'Which languages do you speak in recordings?'}
      primary={{ label: 'Next', onPress: () => void onNext() }}
      secondary={{ label: 'Skip', onPress: onSkip }}
      onClose={close}
    >
      <StepSection id="languages" step={step} />
      <StepSection id="speech-model" step={step} header="Speech model for these" />
      {status === 'ready' ? null : (
        <View style={[styles.card, { backgroundColor: colors.panel, borderColor: colors.edge }]}>
          <SettingsRow
            title="Download now"
            description={`${useMobileData ? 'On Wi-Fi or mobile data' : 'On Wi-Fi only'} · carries on in the background`}
            wrapDescription
            right={
              <Toggle
                accessibilityLabel="Download now"
                value={downloadNow}
                onChange={async (value) => setDownloadNow(value)}
              />
            }
          />
        </View>
      )}
    </WizardFrame>
  );
}

const styles = StyleSheet.create({
  card: { borderWidth: 1, borderRadius: radius.card, overflow: 'hidden' },
});
