import { useMemo } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import type { StepContext } from '../../settings/types';
import { radius, space, type, useTheme } from '../../theme';
import { StepSection } from '../StepSection';
import type { StepBodyProps } from '../stepTypes';
import { WizardFrame } from '../WizardFrame';

// P8's fixed example. It is not the person's own audio.
const asSpoken = 'so um we we need to ship the, the beta by Friday I think, yeah';
const cleaned = 'We need to ship the beta by Friday, I think.';

// The optional Clean-up step: a before and after, then the Clean-up section drawn as in Settings (K4).
export function CleanupStep({ mode, progress, next, skip, close }: StepBodyProps) {
  const { colors } = useTheme();
  // This section sets no primary button of its own, so the step's Done stays.
  const step = useMemo<StepContext>(
    () => ({ mode, next, setPrimary: () => undefined }),
    [mode, next],
  );
  return (
    <WizardFrame
      testID="step-cleanup"
      progress={progress}
      eyebrow="Clean-up"
      heading="Tidy transcripts after upload?"
      primary={{ label: 'Done', onPress: next }}
      secondary={{ label: 'Skip', onPress: skip }}
      onClose={close}
    >
      <View testID="cleanup-before-after" style={styles.example}>
        <View style={[styles.raw, { borderColor: colors.edgeStrong }]}>
          <Text style={[type.caption, { color: colors.inkMuted }]}>AS SPOKEN</Text>
          <Text style={[type.body, { color: colors.ink }]}>{asSpoken}</Text>
        </View>
        <View style={[styles.clean, { backgroundColor: colors.okSoft }]}>
          <Text style={[type.caption, { color: colors.inkMuted }]}>LIGHT CLEAN-UP</Text>
          <Text style={[type.body, { color: colors.ink }]}>{cleaned}</Text>
        </View>
      </View>
      <Text style={[type.small, { color: colors.inkMuted }]}>
        Runs on your server with your admin's AI model. The words as spoken are always kept.
      </Text>
      <StepSection id="cleanup" step={step} header="Clean-up · on your server" />
    </WizardFrame>
  );
}

const styles = StyleSheet.create({
  example: { gap: space.s },
  raw: {
    borderWidth: 1,
    borderStyle: 'dashed',
    borderRadius: radius.card,
    padding: space.m,
    gap: space.xs,
  },
  clean: { borderRadius: radius.card, padding: space.m, gap: space.xs },
});
