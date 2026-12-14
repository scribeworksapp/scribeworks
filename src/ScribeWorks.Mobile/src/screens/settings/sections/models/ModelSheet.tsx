import { StyleSheet, Text, View } from 'react-native';
import { useState } from 'react';
import { useServices } from '../../../../services/ServicesProvider';
import { BottomSheet, radius, space, type, useTheme } from '../../../../theme';
import { CloudKeySheet } from './CloudKeySheet';
import { ModelChoiceRow } from './ModelChoiceRow';
import { statePill } from './ModelPill';
import { useModelChoices } from './useModelChoices';

// The longest of the words stateText gives.
const widestState = 'Download failed';
// A cloud model has no download state: its row always says this, so it reserves exactly that.
const cloudState = 'Sends audio to OpenRouter';

// M6: the same rows as the wizard, each with where the model is. Picking one selects it and closes the sheet.
export function ModelSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { colors } = useTheme();
  const { models, selected, choices } = useModelChoices();
  const { cloudKey } = useServices();
  const [keying, setKeying] = useState(false);
  const isCloud = (id: string) =>
    models.catalog().find((model) => model.id === id)?.engine === 'openrouter';
  const stateText = (id: string) => {
    const state = models.state(id);
    if (isCloud(id)) return cloudState;
    if (state.status === 'ready') return 'On this phone';
    return statePill(state).text;
  };
  return (
    <>
      <BottomSheet open={open} onClose={onClose} title="Speech model" scroll testID="option-sheet">
        <View style={[styles.card, { backgroundColor: colors.panel, borderColor: colors.edge }]}>
          {choices.map((choice, i) => (
            <ModelChoiceRow
              key={choice.model.id}
              choice={choice}
              selected={choice.model.id === selected.id}
              first={i === 0}
              state={stateText(choice.model.id)}
              stateWidest={isCloud(choice.model.id) ? cloudState : widestState}
              onPress={() => {
                if (choice.model.engine === 'openrouter') {
                  // A cloud model is chosen only with a key saved; without one the sheet asks for it first.
                  void cloudKey.load().then((key) => {
                    if (key) {
                      void models.select(choice.model.id);
                      onClose();
                    } else {
                      setKeying(true);
                      onClose();
                    }
                  });
                  return;
                }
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
      <CloudKeySheet open={keying} onClose={() => setKeying(false)} />
    </>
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
