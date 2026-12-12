import { StyleSheet, Text } from 'react-native';
import { languageName, languageTag } from '../../core/languages/languages';
import { chromeText, fonts, mono, radius, type, useTheme } from '../../theme';

// The small tag after a line that is not in the recording's main language (A1): "TH", labelled "Thai".
export function LanguageTag({ code }: { code: string }) {
  const { colors } = useTheme();
  return (
    <Text
      {...chromeText}
      accessibilityLabel={languageName(code)}
      style={[styles.tag, { color: colors.ok, backgroundColor: colors.okSoft }]}
    >
      {languageTag(code)}
    </Text>
  );
}

const styles = StyleSheet.create({
  tag: {
    ...type.caption,
    fontFamily: mono ?? fonts.bold,
    fontWeight: '700',
    borderRadius: radius.control / 2,
    paddingHorizontal: 5,
    overflow: 'hidden',
  },
});
