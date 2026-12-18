import { isCloudEngine } from '../../../../core/transcribe/ModelStore';
import { StyleSheet, View } from 'react-native';
import { radius, useTheme } from '../../../../theme';
import { settingsSectionTestIds } from '../../../screenTestIds';
import { ModelChoiceRow } from './ModelChoiceRow';
import { useModelChoices } from './useModelChoices';

// The wizard's list (M2-M4): K1's ranking, best first, the unusable ones greyed at the end.
export function ModelRadioList() {
  const { colors } = useTheme();
  const { models, selected, choices } = useModelChoices();
  return (
    <View
      style={[styles.root, { backgroundColor: colors.panel, borderColor: colors.edge }]}
      testID={settingsSectionTestIds.transcription}
      accessibilityRole="radiogroup"
    >
      {choices
        .filter((choice) => !isCloudEngine(choice.model.engine))
        .map((choice, i) => (
          <ModelChoiceRow
            key={choice.model.id}
            choice={choice}
            selected={choice.model.id === selected.id}
            first={i === 0}
            onPress={() => void models.select(choice.model.id)}
          />
        ))}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { borderWidth: 1, borderRadius: radius.card, overflow: 'hidden' },
});
