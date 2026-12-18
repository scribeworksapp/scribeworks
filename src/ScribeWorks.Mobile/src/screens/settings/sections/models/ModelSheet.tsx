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
const cloudStates = {
  openrouter: 'Sends audio to OpenRouter',
  server: 'Sends audio to your server',
} as const;

const noServerModel = 'Your server has no speech model yet. An admin sets one in Settings › AI.';
const serverUnreachable = "Couldn't ask your server what speech model it has. Try again.";

// M6: the same rows as the wizard, each with where the model is. Picking one selects it and closes the sheet.
export function ModelSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { colors } = useTheme();
  const { models, selected, choices } = useModelChoices();
  const { cloudKey, ai } = useServices();
  const [keying, setKeying] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  // The words a cloud model's row says instead of a download state, or null for a model that runs on this phone.
  const cloudStateOf = (id: string) => {
    const engine = models.catalog().find((model) => model.id === id)?.engine;
    return engine === 'openrouter' || engine === 'server' ? cloudStates[engine] : null;
  };
  const stateText = (id: string) => {
    const state = models.state(id);
    const cloud = cloudStateOf(id);
    if (cloud) return cloud;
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
              stateWidest={cloudStateOf(choice.model.id) ?? widestState}
              onPress={() => {
                setNotice(null);
                if (choice.model.engine === 'server') {
                  // The server's model is chosen only when the server has one: its admin sets it in Settings › AI.
                  void ai.getAiSettings().then(
                    (view) => {
                      if (view.tasks.some((task) => task.task === 'transcription' && task.model)) {
                        void models.select(choice.model.id);
                        onClose();
                      } else {
                        setNotice(noServerModel);
                      }
                    },
                    () => setNotice(serverUnreachable),
                  );
                  return;
                }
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
        {notice ? (
          <Text
            style={[type.body, styles.note, { color: colors.danger }]}
            testID="model-sheet-notice"
          >
            {notice}
          </Text>
        ) : null}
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
