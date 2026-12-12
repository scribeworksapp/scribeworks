import { useMemo, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { useModelDownload } from '../../screens/settings/sections/SpeechModelSection';
import { useModelStore } from '../../screens/settings/sections/modelControls';
import { useServices } from '../../services/ServicesProvider';
import type { StepContext } from '../../settings/types';
import { radius, SettingsRow, Toggle, useTheme } from '../../theme';
import { networkAllowed } from '../../upload/deviceEdges';
import type { StepBodyProps } from '../stepTypes';
import { StepSection } from '../StepSection';
import { WizardFrame } from '../WizardFrame';

// The speech model section, then "Download now". Next starts the download when the switch is on and the network allows
// it; otherwise the Finish setting up card offers it later.
export function SpeechModelStep({ mode, progress, next, skip, close }: StepBodyProps) {
  const { colors } = useTheme();
  const { uploadSettings } = useServices();
  const models = useModelStore();
  const { download } = useModelDownload();
  const [downloadNow, setDownloadNow] = useState(true);
  const step = useMemo<StepContext>(
    () => ({ mode, next, setPrimary: () => undefined }),
    [mode, next],
  );

  const selectedId = models.selectedId();
  const status = models.state(selectedId).status;
  const useMobileData = uploadSettings.get().useMobileData;

  const onNext = async () => {
    if (downloadNow && (status === 'missing' || status === 'failed')) {
      if (await networkAllowed(useMobileData)) download(selectedId);
    }
    next();
  };

  return (
    <WizardFrame
      testID="step-speech-model"
      progress={progress}
      eyebrow="Speech model"
      heading="Which speech model should this phone use?"
      primary={{ label: 'Next', onPress: () => void onNext() }}
      secondary={{ label: 'Skip', onPress: skip }}
      onClose={close}
    >
      <StepSection id="speech-model" step={step} />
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
