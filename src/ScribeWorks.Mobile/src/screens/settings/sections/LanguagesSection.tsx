import { useLayoutEffect, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { languageName } from '../../../core/languages/languages';
import {
  addLanguage,
  defaultLanguage,
  moveLanguage,
  removeLanguage,
  setLanguageOn,
} from '../../../core/languages/list';
import { knows } from '../../../core/transcribe/modelLanguages';
import { SettingsAnchor } from '../../../settings/SettingsAnchor';
import {
  sectionTestId,
  type SearchEntry,
  type SectionModule,
  type SectionProps,
} from '../../../settings/types';
import { chromeText, fonts, Icon, radius, space, Tappable, type, useTheme } from '../../../theme';
import { AddLanguageSheet } from './languages/AddLanguageSheet';
import { clearDrag } from './languages/dragOrder';
import { LanguageRow, useDragState } from './languages/LanguageRow';
import { useModelStore } from './modelControls';

// Settings › Languages you record in (D2, D4, D17): the ordered list, one switch each. The first one that is on is
// the default. A language the selected model doesn't know is greyed, never removed. The wizard step draws this same
// section.
export function LanguagesSection({ step }: SectionProps) {
  const { colors } = useTheme();
  const models = useModelStore();
  const drag = useDragState();
  const [adding, setAdding] = useState(false);

  const list = models.languages();
  const catalog = models.catalog();
  const selected = catalog.find((m) => m.id === models.selectedId()) ?? catalog[0];
  const fallback = defaultLanguage(list);
  // The default language is never greyed: the notice under the model row says what the model can't do (M7).
  const unknown = (code: string) => code !== fallback && !knows(selected, code);
  // The rows stay where the drag left them until the list has rendered in its new order; then nothing is held.
  const order = list.map((item) => item.code).join(',');
  useLayoutEffect(() => clearDrag(drag), [order]);

  const move = (from: number, to: number) => {
    const current = models.languages();
    const next = moveLanguage(current, from, to);
    if (next === current) return clearDrag(drag);
    // A save that fails or leaves the order as it was never renders a new order, so clear here too.
    models.setLanguages(next).then(
      () => {
        if (models.languages() === current) clearDrag(drag);
      },
      () => clearDrag(drag),
    );
  };

  const anyGreyed = list.some((item) => unknown(item.code));

  // M8 shows the line when a row is greyed. M1 explains the order in the wizard; Settings (M5, M7) doesn't.
  const hint =
    list.length === 0
      ? null
      : anyGreyed
        ? 'Your list is kept for the other models.'
        : step
          ? "The first one is your default: it's used when a phrase is unclear. Drag to change the order."
          : null;

  const subtitle = (code: string, on: boolean) => {
    if (unknown(code)) return `${selected.shortName} doesn't know ${languageName(code)}`;
    if (!on) return 'Off at the start';
    return code === fallback ? 'On at the start · used when unsure' : 'On at the start';
  };

  return (
    <>
      <SettingsAnchor rowId="languages.language">
        <View style={styles.root} testID={sectionTestId('languages')}>
          {list.length === 0 ? (
            <View
              style={[
                styles.card,
                styles.empty,
                { backgroundColor: colors.panel, borderColor: colors.edge },
              ]}
            >
              <View
                style={[
                  styles.emptyIcon,
                  { backgroundColor: colors.ground, borderColor: colors.edge },
                ]}
              >
                <Icon name="language" color={colors.inkMuted} size={28} />
              </View>
              <Text {...chromeText} style={[type.title, { color: colors.ink }]}>
                No languages yet
              </Text>
              <Text {...chromeText} style={[type.body, styles.centred, { color: colors.inkMuted }]}>
                Whisper works out the language of each phrase by itself. If you always speak the
                same few, add them: it gets them right more often.
              </Text>
            </View>
          ) : (
            <GestureHandlerRootView
              style={[styles.card, { backgroundColor: colors.panel, borderColor: colors.edge }]}
            >
              {list.map((item, index) => (
                <LanguageRow
                  key={item.code}
                  index={index}
                  count={list.length}
                  code={item.code}
                  name={languageName(item.code)}
                  on={item.on}
                  subtitle={subtitle(item.code, item.on)}
                  greyed={unknown(item.code)}
                  drag={drag}
                  onToggle={(on) =>
                    models.setLanguages(setLanguageOn(models.languages(), item.code, on))
                  }
                  onMove={move}
                  onRemove={() =>
                    void models.setLanguages(removeLanguage(models.languages(), item.code))
                  }
                />
              ))}
            </GestureHandlerRootView>
          )}
          <Tappable
            accessibilityRole="button"
            accessibilityLabel="Add a language"
            haptic="selection"
            onPress={() => setAdding(true)}
            style={[styles.add, { borderColor: colors.edgeStrong }]}
          >
            <Icon name="plus" color={colors.signalText} size={22} />
            <Text
              {...chromeText}
              style={[type.body, { color: colors.signalText, fontFamily: fonts.bold }]}
            >
              Add a language
            </Text>
          </Tappable>
          {hint ? (
            <Text {...chromeText} style={[type.small, { color: colors.inkMuted }]}>
              {hint}
            </Text>
          ) : null}
        </View>
      </SettingsAnchor>
      <AddLanguageSheet
        open={adding}
        added={new Set(list.map((item) => item.code))}
        onPick={(code) => {
          void models.setLanguages(addLanguage(models.languages(), code));
          setAdding(false);
        }}
        onClose={() => setAdding(false)}
      />
    </>
  );
}

const search: readonly SearchEntry[] = [
  {
    rowId: 'languages.language',
    title: 'Languages you record in',
    description: 'Which languages to listen for, and in what order',
    keywords: [
      'languages',
      'add',
      'order',
      'default',
      'whisper',
      'detect',
      'thai',
      'english',
      'speech',
    ],
  },
];

export const section: SectionModule = { Component: LanguagesSection, search };

const styles = StyleSheet.create({
  root: { gap: space.m },
  card: { borderWidth: 1, borderRadius: radius.card, overflow: 'hidden' },
  empty: { alignItems: 'center', padding: space.xl, gap: space.m },
  emptyIcon: {
    width: 56,
    height: 56,
    borderRadius: 28,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  centred: { textAlign: 'center' },
  add: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: space.s,
    minHeight: 56,
    borderWidth: 1.5,
    borderStyle: 'dashed',
    borderRadius: radius.card,
  },
});
