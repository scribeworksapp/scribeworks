import { useEffect, useMemo, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { useModelDownload } from '../../screens/settings/sections/SpeechModelSection';
import { useModelStore } from '../../screens/settings/sections/modelControls';
import { rankModels } from '../bestModel';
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
  const { uploadSettings, setup } = useServices();
  const models = useModelStore();
  const { download } = useModelDownload();
  const [downloadNow, setDownloadNow] = useState(true);
  const step = useMemo<StepContext>(
    () => ({ mode, next, setPrimary: () => undefined }),
    [mode, next],
  );

  // The first time the step opens, the first model that fits is picked. After that (the step has an outcome) the
  // person's own choice stays; the suggestion rows in Settings never switch anything.
  const firstVisit = useMemo(() => setup.get().steps['speech-model'] === undefined, [setup]);
  useEffect(() => {
    if (!firstVisit) return;
    const fit = rankModels(models.catalog(), models.languages()).find((c) => !c.disabled);
    if (fit && fit.model.id !== models.selectedId()) void models.select(fit.model.id);
  }, [firstVisit, models]);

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
