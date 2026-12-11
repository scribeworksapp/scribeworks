/* eslint-disable scribeworks/no-raw-pressable, scribeworks/no-raw-modal, scribeworks/no-raw-font-size -- SCR-1133: removed when this file is brought into line */
import { Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { fonts, Icon, useTheme } from '../../theme';

export type SheetOption = { key: string; label: string; detail?: string };

// A bottom sheet of radio options. It is a Modal so it sits above the screen whatever the scroll position or the card
// that opened it (an inline list under the last row opened below the fold on the device). The current option shows a
// check; picking one calls onPick and the caller closes the sheet.
export function OptionSheet({
  title,
  options,
  selectedKey,
  onPick,
  onClose,
}: {
  title: string;
  options: SheetOption[];
  selectedKey: string;
  onPick: (key: string) => void;
  onClose: () => void;
}) {
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  return (
    <Modal visible transparent animationType="fade" onRequestClose={onClose}>
      <View style={styles.backdrop}>
        <Pressable
          accessibilityLabel="Close"
          accessibilityRole="button"
          style={StyleSheet.absoluteFill}
          onPress={onClose}
        />
        <View style={[styles.sheet, { backgroundColor: colors.panel, borderColor: colors.edge }]}>
          <Text style={[styles.title, { color: colors.ink }]}>{title}</Text>
          <ScrollView
            testID="option-sheet-scroll"
            contentContainerStyle={{ paddingBottom: Math.max(insets.bottom, 16) }}
          >
            {options.map((option) => {
              const selected = option.key === selectedKey;
              return (
                <Pressable
                  key={option.key}
                  accessibilityRole="radio"
                  accessibilityState={{ selected }}
                  accessibilityLabel={option.label}
                  style={[styles.option, { borderColor: colors.edge }]}
                  onPress={() => onPick(option.key)}
                >
                  <View style={styles.grow}>
                    <Text style={[styles.label, { color: colors.ink }]}>{option.label}</Text>
                    {option.detail ? (
                      <Text style={[styles.detail, { color: colors.inkMuted }]}>
                        {option.detail}
                      </Text>
                    ) : null}
                  </View>
                  {selected ? <Icon name="check" color={colors.ok} size={24} /> : null}
                </Pressable>
              );
            })}
          </ScrollView>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, justifyContent: 'flex-end', backgroundColor: 'rgba(0,0,0,0.4)' },
  sheet: {
    maxHeight: '70%',
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    borderWidth: 1,
  },
  title: { fontFamily: fonts.bold, fontSize: 20, padding: 20 },
  option: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 20,
    paddingVertical: 16,
    gap: 12,
    borderTopWidth: 1,
  },
  grow: { flex: 1 },
  label: { fontFamily: fonts.medium, fontSize: 18 },
  detail: { fontFamily: fonts.regular, fontSize: 16 },
});
