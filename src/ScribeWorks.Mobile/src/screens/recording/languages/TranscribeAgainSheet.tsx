import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { languageShares } from '../../../core/languages/heard';
import { languageName } from '../../../core/languages/languages';
import { spansLabel } from '../../../core/languages/spans';
import {
  BottomSheet,
  Button,
  chromeText,
  fonts,
  radius,
  space,
  Tappable,
  type,
  useTheme,
} from '../../../theme';
import { LanguageChips } from '../../languages/LanguageChips';
import { useModelStore } from '../../settings/sections/modelControls';
import type { RecordingPage } from '../recordingPage';

const enginePrefix = 'sherpa-onnx:';

const upperFirst = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);

// A3: the sheet the menu's Transcribe again opens (D7). "As recorded" keeps the languages the recording was made
// with; "The same for the whole recording" replaces them with one set. None picked means any language.
export function TranscribeAgainSheet({ page }: { page: RecordingPage }) {
  const { colors } = useTheme();
  const models = useModelStore();
  const { rec } = page;
  const catalog = models.catalog();
  const selected = catalog.find((m) => m.id === models.selectedId()) ?? catalog[0];
  const list = models.languages();

  const heard = languageShares(page.segments).map((s) => s.code);
  const spanCodes = (rec.languages ?? []).flatMap((span) => span.codes);
  const start = [...new Set(heard.length > 0 ? heard : spanCodes)].filter((code) =>
    selected.languages.includes(code),
  );
  const [choice, setChoice] = useState<'recorded' | 'same'>('recorded');
  const [on, setOn] = useState<readonly string[]>(start);
  const [busy, setBusy] = useState(false);

  // The person's list, then any other language that starts on or was heard, so every code in `on` has a chip.
  const codes = [...new Set([...list.map((item) => item.code), ...start, ...heard])];

  const recordedLabel = rec.languages
    ? upperFirst(spansLabel(rec.languages))
    : rec.language
      ? languageName(rec.language)
      : 'Any language';

  // The engine is stored as 'sherpa-onnx:<model id>'; a bare model id counts as well.
  const usedBefore = rec.engine
    ? rec.engine.startsWith(enginePrefix)
      ? rec.engine.slice(enginePrefix.length)
      : rec.engine
    : null;
  const newModel = usedBefore !== null && usedBefore !== selected.id ? selected : null;

  const toggle = (code: string) => {
    setChoice('same');
    setOn((now) => (now.includes(code) ? now.filter((c) => c !== code) : [...now, code]));
  };

  const run = async () => {
    if (busy) return;
    setBusy(true);
    try {
      await page.transcribeAgain(choice === 'recorded' ? null : [{ fromMs: 0, codes: [...on] }]);
    } finally {
      setBusy(false);
    }
  };

  const card = (picked: boolean) => [
    styles.card,
    {
      backgroundColor: picked ? colors.ground : colors.panel,
      borderColor: picked ? colors.ink : colors.edge,
    },
  ];
  const radio = (picked: boolean) => (
    <View style={[styles.radio, { borderColor: picked ? colors.ink : colors.edgeStrong }]}>
      {picked ? <View style={[styles.dot, { backgroundColor: colors.ink }]} /> : null}
    </View>
  );

  return (
    <BottomSheet
      open
      onClose={page.closeSheet}
      title="Transcribe again"
      testID="transcribe-again-sheet"
      scroll
    >
      <View style={styles.body}>
        <Text {...chromeText} style={[type.body, { color: colors.inkMuted }]}>
          {rec.serverId
            ? 'The summary is made again afterwards. Which languages?'
            : 'Which languages?'}
        </Text>

        <Tappable
          accessibilityRole="radio"
          accessibilityLabel="As recorded"
          accessibilityState={{ selected: choice === 'recorded' }}
          haptic="selection"
          onPress={() => setChoice('recorded')}
          style={card(choice === 'recorded')}
        >
          {radio(choice === 'recorded')}
          <View style={styles.text}>
            <Text {...chromeText} style={[type.body, styles.bold, { color: colors.ink }]}>
              As recorded
            </Text>
            <Text {...chromeText} style={[type.small, { color: colors.inkMuted }]}>
              {recordedLabel}
            </Text>
          </View>
        </Tappable>

        <View style={[...card(choice === 'same'), styles.column]}>
          <Tappable
            accessibilityRole="radio"
            accessibilityLabel="The same for the whole recording"
            accessibilityState={{ selected: choice === 'same' }}
            haptic="selection"
            onPress={() => setChoice('same')}
            style={styles.header}
          >
            {radio(choice === 'same')}
            <View style={styles.text}>
              <Text {...chromeText} style={[type.body, styles.bold, { color: colors.ink }]}>
                The same for the whole recording
              </Text>
              <Text {...chromeText} style={[type.small, { color: colors.inkMuted }]}>
                Pick them here
              </Text>
            </View>
          </Tappable>
          <View style={styles.chips}>
            <LanguageChips
              testID="transcribe-again-chips"
              codes={codes}
              on={on}
              model={selected}
              onToggle={toggle}
              align="start"
            />
          </View>
        </View>

        <Button
          variant="primary"
          label="Transcribe again"
          busy={busy}
          onPress={() => void run()}
          testID="transcribe-again-go"
        />
        {newModel ? (
          <Text {...chromeText} style={[type.small, styles.note, { color: colors.inkMuted }]}>
            {`With ${newModel.name} this time.`}
          </Text>
        ) : null}
      </View>
    </BottomSheet>
  );
}

const styles = StyleSheet.create({
  body: { paddingHorizontal: space.edge, paddingBottom: space.l, gap: space.m },
  card: {
    flexDirection: 'row',
    gap: space.m,
    padding: space.l,
    borderWidth: 1,
    borderRadius: radius.card,
  },
  text: { flex: 1, gap: space.xs },
  column: { flexDirection: 'column', gap: 0 },
  header: { flexDirection: 'row', gap: space.m },
  // Under the title: the radio's width plus the gap.
  chips: { marginLeft: 36, marginTop: space.xs },
  bold: { fontFamily: fonts.bold },
  radio: {
    width: 24,
    height: 24,
    borderRadius: 12,
    borderWidth: 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  dot: { width: 12, height: 12, borderRadius: 6 },
  note: { textAlign: 'center' },
});
