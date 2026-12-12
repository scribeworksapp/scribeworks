import type { ViewStyle } from 'react-native';

// The style keys that place a view in its parent. On a rounded Tappable on Android they move to the clipping View
// around the Pressable, and the Pressable fills it.
const placement = new Set<string>([
  'position',
  'top',
  'right',
  'bottom',
  'left',
  'start',
  'end',
  'inset',
  'insetBlock',
  'insetInline',
  'margin',
  'marginTop',
  'marginRight',
  'marginBottom',
  'marginLeft',
  'marginStart',
  'marginEnd',
  'marginHorizontal',
  'marginVertical',
  'flex',
  'flexGrow',
  'flexShrink',
  'flexBasis',
  'alignSelf',
  'width',
  'height',
  'minWidth',
  'maxWidth',
  'minHeight',
  'maxHeight',
  'aspectRatio',
  'zIndex',
  'elevation',
  'transform',
]);

const corners = [
  'borderRadius',
  'borderTopLeftRadius',
  'borderTopRightRadius',
  'borderBottomLeftRadius',
  'borderBottomRightRadius',
  'borderTopStartRadius',
  'borderTopEndRadius',
  'borderBottomStartRadius',
  'borderBottomEndRadius',
] as const;

export function isRounded(style: ViewStyle): boolean {
  return corners.some((key) => {
    const value = style[key];
    return typeof value === 'number' ? value > 0 : value !== undefined;
  });
}

// Android draws a Pressable's ripple in its own background and clips it to its rectangle, not its corners, so a round
// button showed a square ripple (SCR-1203). A parent with the same corners and overflow hidden clips it. This splits a
// flattened style into that parent's (placement and corners) and the Pressable's (the rest, filling the parent).
export function splitRoundedStyle(style: ViewStyle): { outer: ViewStyle; inner: ViewStyle } {
  const outer: Record<string, unknown> = { overflow: 'hidden' };
  const inner: Record<string, unknown> = { flexGrow: 1 };
  for (const [key, value] of Object.entries(style)) {
    if (placement.has(key)) outer[key] = value;
    else inner[key] = value;
    if ((corners as readonly string[]).includes(key)) outer[key] = value;
  }
  return { outer: outer as ViewStyle, inner: inner as ViewStyle };
}
