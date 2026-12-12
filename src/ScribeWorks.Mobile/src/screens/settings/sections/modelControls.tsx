import { useEffect, useState } from 'react';
import { StyleSheet, Text } from 'react-native';
import type { ModelDownloads } from '../../../core/transcribe/ModelStore';
import { useServices } from '../../../services/ServicesProvider';
import { chromeText, space, Tappable, type, useTheme } from '../../../theme';

// A small text action at the end of a row (Get, Cancel, Try again).
export function TextAction({
  label,
  text,
  onPress,
  tone,
  tight,
}: {
  label: string;
  text: string;
  onPress: () => void;
  tone: 'signal' | 'muted';
  // Beside a button: no padding above and below the text (the touch area grows by hitSlop), so the row is as high as the button.
  tight?: boolean;
}) {
  const { colors } = useTheme();
  return (
    <Tappable
      accessibilityRole="button"
      accessibilityLabel={label}
      haptic="selection"
      hitSlop={tight ? { top: space.s, bottom: space.s } : undefined}
      onPress={onPress}
    >
      <Text
        {...chromeText}
        style={[
          type.small,
          { color: tone === 'signal' ? colors.signalText : colors.inkMuted },
          tight ? null : styles.action,
        ]}
      >
        {text}
      </Text>
    </Tappable>
  );
}

// Starts a model download; an abort is the person cancelling, anything else is reported through `fail`.
export function runDownload(
  store: ModelDownloads,
  id: string,
  fail: (message: string | null) => void,
): void {
  fail(null);
  store
    .ensure(id, () => undefined, new AbortController().signal)
    .catch((e: unknown) => {
      if (!(e instanceof Error && e.name === 'AbortError')) {
        fail(e instanceof Error ? e.message : 'The download failed');
      }
    });
}

// The transcription models, redrawn whenever the model store changes.
export function useModelStore() {
  const { models } = useServices();
  const [, rerender] = useState(0);
  useEffect(() => models.subscribe(() => rerender((n) => n + 1)), [models]);
  return models;
}

const styles = StyleSheet.create({
  action: { paddingVertical: space.s },
});
