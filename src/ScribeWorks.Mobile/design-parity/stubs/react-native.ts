// The browser's react-native, with the font scale of the phone's settings (?fontScale=1.3, D19): Text and TextInput
// scale their font size and line height by min(fontScale, maxFontSizeMultiplier ?? fontScale), as the device does.
import { createElement, forwardRef, type ComponentType } from 'react';
import { StyleSheet, Text as WebText, TextInput as WebTextInput } from 'react-native-web';

export * from 'react-native-web';

export const fontScale = Number(new URLSearchParams(location.search).get('fontScale') ?? 1);

type TextProps = { style?: unknown; maxFontSizeMultiplier?: number };
type Loose = ComponentType<Record<string, unknown>>;

function scaled(Base: Loose) {
  return forwardRef<unknown, TextProps>(function Scaled(props, ref) {
    const factor = Math.min(fontScale, props.maxFontSizeMultiplier ?? fontScale);
    if (factor === 1) return createElement(Base, { ...props, ref });
    const flat = StyleSheet.flatten(props.style as never) as {
      fontSize?: number;
      lineHeight?: number;
    } | null;
    const style = [
      props.style,
      flat?.fontSize ? { fontSize: flat.fontSize * factor } : null,
      flat?.lineHeight ? { lineHeight: flat.lineHeight * factor } : null,
    ];
    return createElement(Base, { ...props, style, ref });
  });
}

export const Text = scaled(WebText as unknown as Loose);
export const TextInput = scaled(WebTextInput as unknown as Loose);
