import { StyleSheet, Text, View, type StyleProp, type TextStyle } from 'react-native';
import { numeric } from './tokens';

export interface LiveTextProps {
  // What is shown, and read out unless `accessibilityLabel` says it better.
  text: string;
  accessibilityLabel?: string;
  // The longest text this can show, e.g. 'Downloading 99%' or '375 of 375 MB'. It sets the width and is never read out.
  widest: string;
  style?: StyleProp<TextStyle>;
  // Passed to both lines, as `chromeText` is to other chrome text, so the sizer and the shown text scale alike.
  maxFontSizeMultiplier?: number;
  testID?: string;
}

// One line of text whose width does not change while it does. `widest` is laid out invisibly in the same style and
// `text` is drawn over it, so a neighbour never moves and the line never wraps.
export function LiveText({
  text,
  accessibilityLabel,
  widest,
  style,
  testID,
  maxFontSizeMultiplier,
}: LiveTextProps) {
  return (
    <View>
      <Text
        numberOfLines={1}
        maxFontSizeMultiplier={maxFontSizeMultiplier}
        style={[style, numeric, styles.sizer]}
        accessibilityElementsHidden
        importantForAccessibility="no-hide-descendants"
      >
        {widest}
      </Text>
      <Text
        numberOfLines={1}
        maxFontSizeMultiplier={maxFontSizeMultiplier}
        style={[style, numeric, styles.shown]}
        accessibilityLabel={accessibilityLabel}
        testID={testID}
      >
        {text}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  sizer: { opacity: 0 },
  shown: { position: 'absolute', left: 0, right: 0, top: 0 },
});
