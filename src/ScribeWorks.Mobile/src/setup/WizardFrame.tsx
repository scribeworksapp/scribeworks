import type { ReactNode } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { WizardPrimary } from '../settings/types';
import { Button, chromeText, IconButton, radius, space, type, useTheme } from '../theme';

export interface WizardFrameProps {
  // With progress: dots and "n of m". Without it (a step opened from the card): "Optional".
  progress?: { index: number; count: number };
  eyebrow?: string;
  heading: string;
  intro?: string;
  primary: WizardPrimary;
  secondary?: { label: string; onPress(): void };
  onClose?(): void;
  children?: ReactNode;
  testID?: string;
}

export const wizardTestIds = {
  close: 'wizard-close',
  dots: 'wizard-dots',
  stepLabel: 'wizard-step-label',
  primary: 'wizard-primary',
  secondary: 'wizard-secondary',
} as const;

// The frame every step draws (P1 to P12): the close button, the dots and "n of m", the eyebrow, the heading, the intro,
// a scrolling body and the bottom bar. A step body fills the body and sets its own buttons.
export function WizardFrame({
  progress,
  eyebrow,
  heading,
  intro,
  primary,
  secondary,
  onClose,
  children,
  testID,
}: WizardFrameProps) {
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  return (
    <View
      testID={testID}
      style={[styles.root, { backgroundColor: colors.ground, paddingTop: insets.top }]}
    >
      <View style={styles.top}>
        <View style={styles.close}>
          {onClose ? (
            <IconButton
              icon="close"
              accessibilityLabel="Close setup"
              testID={wizardTestIds.close}
              onPress={onClose}
            />
          ) : null}
        </View>
        {progress ? (
          <View
            testID={wizardTestIds.dots}
            accessibilityElementsHidden
            importantForAccessibility="no-hide-descendants"
            style={styles.dots}
          >
            {Array.from({ length: progress.count }, (_, i) => (
              <View
                key={i}
                style={[
                  styles.dot,
                  {
                    backgroundColor:
                      i === progress.index
                        ? colors.signal
                        : i < progress.index
                          ? colors.inkMuted
                          : colors.edgeStrong,
                  },
                ]}
              />
            ))}
          </View>
        ) : (
          <View style={styles.dots} />
        )}
        <Text
          {...chromeText}
          testID={wizardTestIds.stepLabel}
          style={[type.small, styles.label, { color: colors.inkMuted }]}
        >
          {progress ? `${progress.index + 1} of ${progress.count}` : 'Optional'}
        </Text>
      </View>
      <ScrollView contentContainerStyle={styles.body}>
        {eyebrow ? (
          <Text
            {...chromeText}
            style={[type.caption, styles.eyebrow, { color: colors.signalText }]}
          >
            {eyebrow.toUpperCase()}
          </Text>
        ) : null}
        <Text accessibilityRole="header" style={[type.screen, { color: colors.ink }]}>
          {heading}
        </Text>
        {intro ? <Text style={[type.body, { color: colors.inkMuted }]}>{intro}</Text> : null}
        {children}
      </ScrollView>
      <View
        style={[
          styles.bar,
          {
            backgroundColor: colors.panel,
            borderTopColor: colors.edge,
            paddingBottom: insets.bottom + space.m,
          },
        ]}
      >
        {secondary ? (
          <Button
            variant="quiet"
            label={secondary.label}
            onPress={secondary.onPress}
            testID={wizardTestIds.secondary}
          />
        ) : null}
        <View style={styles.primary}>
          <Button
            variant="primary"
            label={primary.label}
            busyLabel={primary.label}
            busy={primary.busy}
            disabled={primary.disabled}
            onPress={primary.onPress}
            testID={wizardTestIds.primary}
          />
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  top: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: space.edge,
    paddingVertical: space.s,
    gap: space.m,
  },
  close: { width: 40 },
  dots: { flex: 1, flexDirection: 'row', justifyContent: 'center', gap: space.xs },
  dot: { width: 20, height: 4, borderRadius: radius.pill },
  label: { minWidth: 56, textAlign: 'right', fontFamily: type.caption.fontFamily },
  body: { paddingHorizontal: space.edge, paddingBottom: space.xl, gap: space.m },
  eyebrow: { letterSpacing: 1 },
  bar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.m,
    paddingHorizontal: space.edge,
    paddingTop: space.m,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  primary: { flex: 1 },
});
