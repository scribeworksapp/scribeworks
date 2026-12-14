import { BottomSheetTextInput } from '@gorhom/bottom-sheet';
import * as Clipboard from 'expo-clipboard';
import { useEffect, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { useServices } from '../../../../services/ServicesProvider';
import {
  BottomSheet,
  Button,
  chromeText,
  fonts,
  radius,
  size,
  space,
  type,
  useTheme,
} from '../../../../theme';

export const cloudKeySheetTestId = 'cloud-key-sheet';

// The cloud model, when the store lists one.
export function useCloudModel() {
  const { models } = useServices();
  return models.catalog().find((model) => model.engine === 'openrouter') ?? null;
}

// Where a person turns on transcription through OpenRouter, changes its key or turns it off. Saving the key is the opt-in:
// the text above the button says what leaves the phone, and nothing is sent until a key is saved and the model chosen.
export function CloudKeySheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { colors } = useTheme();
  const { cloudKey, models } = useServices();
  const cloud = useCloudModel();
  const [saved, setSaved] = useState(false);
  const [value, setValue] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    let alive = true;
    cloudKey
      .load()
      .then((key) => alive && setSaved(key !== null))
      .catch(() => alive && setSaved(false));
    return () => {
      alive = false;
    };
  }, [open, cloudKey]);

  const close = () => {
    setValue('');
    setError(null);
    onClose();
  };

  const run = async (work: () => Promise<void>, failure: string) => {
    setBusy(true);
    setError(null);
    try {
      await work();
      setValue('');
      onClose();
    } catch {
      setError(failure);
    }
    setBusy(false);
  };

  const save = () =>
    run(async () => {
      if (!cloud) return;
      await cloudKey.save(value.trim());
      await models.select(cloud.id);
    }, "The key couldn't be saved on this phone. Try again.");

  // Without a key the cloud model can't run, so the phone goes back to the first downloaded model.
  const remove = () =>
    run(async () => {
      await cloudKey.clear();
      const local = models.catalog().find((model) => model.engine !== 'openrouter');
      if (local && models.selectedId() === cloud?.id) await models.select(local.id);
    }, "The key couldn't be removed. Try again.");

  return (
    <BottomSheet
      open={open}
      onClose={close}
      title="Transcribe with OpenRouter"
      keyboard
      testID={cloudKeySheetTestId}
    >
      <View style={styles.form}>
        <Text style={[type.body, { color: colors.ink }]}>
          {
            "Each recording's audio is sent from this phone to OpenRouter, and on to the speech host it picks, to be turned into text. ScribeWorks asks for hosts that don't keep audio, but OpenRouter and the host still receive it."
          }
        </Text>
        <Text style={[type.body, { color: colors.ink }]}>
          {
            'OpenRouter charges your account for the seconds of audio. The key stays on this phone and goes only to OpenRouter.'
          }
        </Text>
        <Text
          {...chromeText}
          style={[type.small, styles.label, { color: colors.ink, fontFamily: fonts.bold }]}
        >
          OpenRouter key
        </Text>
        <View style={styles.row}>
          <BottomSheetTextInput
            accessibilityLabel="OpenRouter key"
            placeholder={saved ? 'Saved. Paste a new key to replace it' : 'sk-or-v1-...'}
            placeholderTextColor={colors.inkMuted}
            style={[
              type.body,
              styles.input,
              { color: colors.ink, borderColor: colors.edgeStrong, backgroundColor: colors.panel },
            ]}
            value={value}
            onChangeText={(text) => {
              setValue(text);
              setError(null);
            }}
            autoCapitalize="none"
            autoCorrect={false}
            secureTextEntry
          />
          <Button
            label="Paste"
            variant="secondary"
            size="small"
            onPress={() => {
              void Clipboard.getStringAsync().then((text) => {
                setValue(text.trim());
                setError(null);
              });
            }}
          />
        </View>
        {error ? (
          <Text accessibilityRole="alert" style={[type.small, { color: colors.danger }]}>
            {error}
          </Text>
        ) : null}
        <Button
          label={saved ? 'Save key and use OpenRouter' : 'Send audio to OpenRouter'}
          variant="primary"
          busy={busy}
          disabled={value.trim() === '' || cloud === null}
          onPress={() => void save()}
        />
        {saved ? (
          <Button
            label="Remove key and stop sending audio"
            variant="quiet"
            disabled={busy}
            onPress={() => void remove()}
          />
        ) : null}
      </View>
    </BottomSheet>
  );
}

const styles = StyleSheet.create({
  form: { paddingHorizontal: space.edge, gap: space.s },
  label: { marginTop: space.s },
  row: { flexDirection: 'row', alignItems: 'center', gap: space.s },
  input: {
    flex: 1,
    height: size.button,
    paddingHorizontal: space.m,
    borderWidth: 1,
    borderRadius: radius.control,
  },
});
