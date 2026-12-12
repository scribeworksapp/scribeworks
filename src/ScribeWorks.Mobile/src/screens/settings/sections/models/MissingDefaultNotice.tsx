import { StyleSheet, Text, View } from 'react-native';
import type { ModelInfo } from '../../../../core/transcribe/ModelStore';
import { languageName } from '../../../../core/languages/languages';
import { chromeText, fonts, Icon, radius, space, type, useTheme } from '../../../../theme';

// M7: the selected model doesn't know the default language. The action selects `use`, the first model that does.
export function MissingDefaultNotice({
  model,
  missing,
  use,
  onUse,
}: {
  model: ModelInfo;
  missing: string;
  use: ModelInfo | null;
  onUse: (id: string) => void;
}) {
  const { colors } = useTheme();
  const only = model.languages.length === 1 ? languageName(model.languages[0]) : null;
  const detail = only
    ? `${missing} is your default language, but this model writes everything as ${only}.`
    : `${missing} is your default language. Choose a model that knows it.`;
  return (
    <View
      accessibilityRole="alert"
      style={[styles.root, { backgroundColor: colors.waitSoft }]}
      testID="model-missing-default"
    >
      <Icon name="warning" color={colors.wait} size={20} />
      <Text {...chromeText} style={[type.body, styles.text, { color: colors.wait }]}>
        <Text style={styles.bold}>{`${model.name} doesn't know ${missing}\n`}</Text>
        {`${detail} `}
        {use ? (
          <Text
            accessibilityRole="button"
            onPress={() => onUse(use.id)}
            style={[styles.bold, { color: colors.signalText }]}
          >
            {`Use ${use.name}`}
          </Text>
        ) : null}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flexDirection: 'row',
    gap: space.m,
    padding: space.l,
    borderRadius: radius.card,
    alignItems: 'flex-start',
  },
  text: { flex: 1 },
  bold: { fontFamily: fonts.bold },
});
