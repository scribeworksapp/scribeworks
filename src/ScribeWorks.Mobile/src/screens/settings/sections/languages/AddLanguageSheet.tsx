import { BottomSheetTextInput } from '@gorhom/bottom-sheet';
import { useEffect, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { languages } from '../../../../core/languages/languages';
import {
  BottomSheet,
  chromeText,
  fonts,
  Icon,
  radius,
  size,
  space,
  Tappable,
  type,
  useTheme,
} from '../../../../theme';

// P3: every language of the table by name; the ones already in the list are greyed with "Added". A tap adds the
// language (the caller puts it last and off) and closes the sheet.
export function AddLanguageSheet({
  open,
  added,
  onPick,
  onClose,
}: {
  open: boolean;
  added: ReadonlySet<string>;
  onPick(code: string): void;
  onClose(): void;
}) {
  const { colors } = useTheme();
  const [query, setQuery] = useState('');
  useEffect(() => {
    if (open) setQuery('');
  }, [open]);

  const needle = query.trim().toLocaleLowerCase();
  const shown = languages.filter(
    (language) =>
      needle === '' ||
      language.name.toLocaleLowerCase().includes(needle) ||
      language.nativeName.toLocaleLowerCase().includes(needle),
  );

  return (
    <BottomSheet
      open={open}
      onClose={onClose}
      title="Add a language"
      scroll
      keyboard
      fill
      testID="add-language-sheet"
    >
      <View style={styles.body}>
        <View
          style={[styles.search, { borderColor: colors.edgeStrong, backgroundColor: colors.panel }]}
        >
          <Icon name="search" color={colors.inkMuted} size={20} />
          <BottomSheetTextInput
            accessibilityLabel="Search languages"
            placeholder="Search"
            placeholderTextColor={colors.inkMuted}
            style={[type.body, styles.input, { color: colors.ink }]}
            value={query}
            onChangeText={setQuery}
          />
        </View>
        <View style={[styles.card, { borderColor: colors.edge, backgroundColor: colors.panel }]}>
          {shown.map((language, index) => {
            const isAdded = added.has(language.code);
            return (
              <Tappable
                key={language.code}
                shape="row"
                accessibilityRole="button"
                accessibilityLabel={language.name}
                accessibilityHint={isAdded ? 'Added' : undefined}
                disabled={isAdded}
                haptic="selection"
                onPress={() => onPick(language.code)}
                style={[
                  styles.row,
                  index > 0 ? { borderTopWidth: 1, borderTopColor: colors.edge } : null,
                ]}
                pressedStyle={{ backgroundColor: colors.edge }}
              >
                <Text
                  {...chromeText}
                  style={[
                    type.body,
                    { fontFamily: fonts.bold, color: isAdded ? colors.inkMuted : colors.ink },
                  ]}
                >
                  {language.name}
                </Text>
                {isAdded ? (
                  <Text {...chromeText} style={[type.small, { color: colors.inkMuted }]}>
                    Added
                  </Text>
                ) : (
                  <Icon name="plus" color={colors.inkMuted} size={24} />
                )}
              </Tappable>
            );
          })}
        </View>
      </View>
    </BottomSheet>
  );
}

const styles = StyleSheet.create({
  body: { paddingHorizontal: space.edge, gap: space.m, paddingBottom: space.xl },
  search: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.s,
    borderWidth: 1,
    borderRadius: radius.card,
    paddingHorizontal: space.m,
    minHeight: size.listRow1,
  },
  input: { flex: 1, paddingVertical: space.s },
  card: { borderWidth: 1, borderRadius: radius.card, overflow: 'hidden' },
  row: {
    minHeight: size.listRow1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: space.edge,
  },
});
