import { BottomSheetTextInput } from '@gorhom/bottom-sheet';
import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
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
} from '../../theme';

const label = /^[a-z0-9]([a-z0-9-]*[a-z0-9])?$/;

// A host name such as example.com: two or more dot-separated labels of letters, digits and inner hyphens.
export function isHostName(value: string): boolean {
  const labels = value.split('.');
  return labels.length >= 2 && labels.every((l) => l.length <= 63 && label.test(l));
}

// A bottom sheet for adding one allowed domain. The field is checked as a host name before anything is saved. onSave
// resolves once the domain is saved or held, or rejects with the message to show under the field.
export function AddDomainSheet({
  open,
  onSave,
  onClose,
}: {
  open: boolean;
  onSave: (domain: string) => Promise<void>;
  onClose: () => void;
}) {
  const { colors } = useTheme();
  const [value, setValue] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const close = () => {
    setValue('');
    setError(null);
    onClose();
  };

  const save = async () => {
    const domain = value.trim().toLowerCase();
    if (!isHostName(domain)) {
      setError('That is not a domain. Use a name like example.com.');
      return;
    }
    setSaving(true);
    setError(null);
    try {
      await onSave(domain);
      setValue('');
      onClose();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'The domain was not saved.');
    }
    setSaving(false);
  };

  return (
    <BottomSheet
      open={open}
      onClose={close}
      title="Add a domain"
      keyboard
      testID="add-domain-sheet"
    >
      <View style={styles.form}>
        <Text {...chromeText} style={[type.small, { color: colors.ink, fontFamily: fonts.bold }]}>
          Domain
        </Text>
        <BottomSheetTextInput
          accessibilityLabel="Domain"
          placeholder="example.com"
          placeholderTextColor={colors.inkMuted}
          style={[
            type.body,
            styles.input,
            { color: colors.ink, borderColor: colors.edgeStrong, backgroundColor: colors.panel },
          ]}
          value={value}
          onChangeText={setValue}
          autoCapitalize="none"
          autoCorrect={false}
          keyboardType="url"
        />
        {error ? (
          <Text accessibilityRole="alert" style={[type.small, { color: colors.danger }]}>
            {error}
          </Text>
        ) : null}
        <Button label="Add" variant="primary" busy={saving} onPress={() => void save()} />
      </View>
    </BottomSheet>
  );
}

const styles = StyleSheet.create({
  form: { paddingHorizontal: space.edge, gap: space.xs },
  input: {
    height: size.button,
    paddingHorizontal: space.m,
    borderWidth: 1,
    borderRadius: radius.control,
    marginBottom: space.s,
  },
});
