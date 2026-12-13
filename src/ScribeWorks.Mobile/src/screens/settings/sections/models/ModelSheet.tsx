import { StyleSheet, Text, View } from 'react-native';
import { BottomSheet, radius, space, type, useTheme } from '../../../../theme';
import { ModelChoiceRow } from './ModelChoiceRow';
import { statePill } from './ModelPill';
import { useModelChoices } from './useModelChoices';

// The longest of the words stateText gives.
const widestState = 'Download failed';

// M6: the same rows as the wizard, each with where the model is. Picking one selects it and closes the sheet.
export function ModelSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { colors } = useTheme();
  const { models, selected, choices } = useModelChoices();
  const stateText = (id: string) => {
    const state = models.state(id);
    if (state.status === 'ready') return 'On this phone';
    return statePill(state).text;
  };
  return (
    <BottomSheet open={open} onClose={onClose} title="Speech model" scroll testID="option-sheet">
      <View style={[styles.card, { backgroundColor: colors.panel, borderColor: colors.edge }]}>
        {choices.map((choice, i) => (
          <ModelChoiceRow
            key={choice.model.id}
            choice={choice}
            selected={choice.model.id === selected.id}
            first={i === 0}
            state={stateText(choice.model.id)}
            stateWidest={widestState}
            onPress={() => {
              void models.select(choice.model.id);
              onClose();
            }}
          />
        ))}
      </View>
      <Text style={[type.body, styles.note, { color: colors.inkMuted }]}>
        A change applies to recordings transcribed from now on.
      </Text>
    </BottomSheet>
  );
}

const styles = StyleSheet.create({
  card: {
    borderWidth: 1,
    borderRadius: radius.card,
    overflow: 'hidden',
    marginHorizontal: space.edge,
  },
  note: { paddingHorizontal: space.edge, paddingVertical: space.m },
});
