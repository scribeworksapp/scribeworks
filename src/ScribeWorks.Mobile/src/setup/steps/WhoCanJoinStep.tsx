import { useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { StyleSheet, Text } from 'react-native';
import { useServices } from '../../services/ServicesProvider';
import type { StepContext, WizardPrimary } from '../../settings/types';
import { type, useTheme } from '../../theme';
import { StepSection } from '../StepSection';
import type { StepBodyProps } from '../stepTypes';
import { WizardFrame } from '../WizardFrame';

// P11, for admins: who can join this server. The section takes over the frame's button in a first run, so Next saves
// the choice and the domains the admin added.
export function WhoCanJoinStep({ mode, progress, next, skip, close }: StepBodyProps) {
  const { colors } = useTheme();
  const { session } = useServices();
  const current = useSyncExternalStore(session.subscribe, session.get);
  const host = current ? hostOf(current.serverUrl) : 'your server';
  const [primary, setPrimary] = useState<WizardPrimary | null>(null);
  // `next` is a new function each render, so the step context keeps the latest one in a ref and stays the same object.
  const nextRef = useRef(next);
  nextRef.current = next;
  const step = useMemo<StepContext>(
    () => ({ mode, next: () => nextRef.current(), setPrimary }),
    [mode],
  );
  return (
    <WizardFrame
      testID="step-who-can-join"
      progress={progress}
      eyebrow="Your server · admins"
      heading={`Who can join ${host}?`}
      primary={primary ?? { label: 'Next', onPress: next }}
      secondary={{ label: 'Skip', onPress: skip }}
      onClose={close}
    >
      <StepSection id="who-can-join" step={step} />
      <Text style={[type.small, styles.line, { color: colors.inkMuted }]}>
        New people show up in Settings › Account &amp; server, and in People on the web, for you to
        approve.
      </Text>
    </WizardFrame>
  );
}

function hostOf(serverUrl: string): string {
  try {
    return new URL(serverUrl).host;
  } catch {
    return serverUrl;
  }
}

const styles = StyleSheet.create({ line: { paddingHorizontal: 4 } });
