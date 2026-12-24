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
import { engineModelId } from '../../../models/engineModel';
import { LanguageChips } from '../../languages/LanguageChips';
import { useModelStore } from '../../settings/sections/modelControls';
import type { RecordingPage } from '../recordingPage';
import { useServerAgainModel } from '../server/useServerAgainModel';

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
  // Where is asked only when the server can do it.
  const serverModel = useServerAgainModel(rec);
  const [where, setWhere] = useState<'server' | 'phone'>('server');
  const onServer = serverModel !== null && (where === 'server' || !page.hasAudio);
  const [failure, setFailure] = useState<string | null>(null);

  // The person's list, then any other language that starts on or was heard, so every code in `on` has a chip.
  const codes = [...new Set([...list.map((item) => item.code), ...start, ...heard])];

  const recordedLabel = rec.languages
    ? upperFirst(spansLabel(rec.languages))
    : rec.language
      ? languageName(rec.language)
      : 'Any language';

  const usedBefore = engineModelId(rec.engine);
  const newModel = usedBefore !== null && usedBefore !== selected.id ? selected : null;

  const toggle = (code: string) => {
    setChoice('same');
    setOn((now) => (now.includes(code) ? now.filter((c) => c !== code) : [...now, code]));
  };

  const run = async () => {
    if (busy) return;
    setBusy(true);
    setFailure(null);
    try {
      if (onServer) {
        await page.transcribeAgainOnServer(serverModel);
        return;
      }
      const spans = choice === 'recorded' ? null : [{ fromMs: 0, codes: [...on] }];
      // Someone who uses the server may have no model on the phone: ask before anything on the page goes.
      if (serverModel && models.state(selected.id).status !== 'ready') {
        page.closeSheet();
        await page.transcribeOnPhone(spans);
        return;
      }
      await page.transcribeAgain(spans);
    } catch (error) {
      setFailure(error instanceof Error ? error.message : String(error));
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
          {serverModel
            ? 'The new transcript replaces this one. Your corrections stay in the history.'
            : rec.serverId
              ? 'The summary is made again afterwards. Which languages?'
              : 'Which languages?'}
        </Text>

        {serverModel ? (
          <>
            <Text {...chromeText} style={[type.small, styles.heading, { color: colors.inkMuted }]}>
              WHERE
            </Text>
            <Tappable
              accessibilityRole="radio"
              accessibilityLabel="On your server"
              accessibilityState={{ selected: onServer }}
              haptic="selection"
              onPress={() => {
                setWhere('server');
                setChoice('recorded');
              }}
              style={card(onServer)}
              testID="transcribe-again-where-server"
            >
              {radio(onServer)}
              <View style={styles.text}>
                <Text {...chromeText} style={[type.body, styles.bold, { color: colors.ink }]}>
                  On your server
                </Text>
                <Text {...chromeText} style={[type.small, { color: colors.inkMuted }]}>
                  {`${serverModel.name} · the audio is already there`}
                </Text>
              </View>
            </Tappable>
            <Tappable
              accessibilityRole="radio"
              accessibilityLabel="On this phone"
              accessibilityState={{ selected: !onServer, disabled: !page.hasAudio }}
              haptic="selection"
              disabled={!page.hasAudio}
              onPress={() => setWhere('phone')}
              style={card(!onServer)}
              testID="transcribe-again-where-phone"
            >
              {radio(!onServer)}
              <View style={styles.text}>
                <Text {...chromeText} style={[type.body, styles.bold, { color: colors.ink }]}>
                  On this phone
                </Text>
                <Text {...chromeText} style={[type.small, { color: colors.inkMuted }]}>
                  {page.hasAudio
                    ? `${selected.name} · ${selected.sizeLabel} · uses battery`
                    : 'This phone no longer has the audio'}
                </Text>
              </View>
            </Tappable>
            <Text {...chromeText} style={[type.small, styles.heading, { color: colors.inkMuted }]}>
              LANGUAGES
            </Text>
          </>
        ) : null}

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

        {onServer ? null : (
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
        )}
        {onServer ? (
          <Text {...chromeText} style={[type.small, { color: colors.inkMuted }]}>
            Your server uses the languages the recording was made with.
          </Text>
        ) : null}
        {failure ? (
          <Text
            accessibilityRole="alert"
            accessibilityLiveRegion="polite"
            style={[type.body, { color: colors.danger }]}
          >
            {failure}
          </Text>
        ) : null}

        <Button
          variant="primary"
          label="Transcribe again"
          busy={busy}
          onPress={() => void run()}
          testID="transcribe-again-go"
        />
        {newModel && !onServer ? (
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
  heading: { fontFamily: fonts.bold, letterSpacing: 1, marginTop: space.s },
});
