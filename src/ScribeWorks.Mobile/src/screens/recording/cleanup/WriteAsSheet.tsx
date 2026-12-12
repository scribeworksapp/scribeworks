import { useEffect, useState } from 'react';
import { BottomSheetTextInput } from '@gorhom/bottom-sheet';
import { StyleSheet, Text, View } from 'react-native';
import type { AffectedView, VocabularyList } from '../../../core/vocabulary/types';
import { ApiFailure } from '../../../core/upload/RecordingsApi';
import { useServices } from '../../../services/ServicesProvider';
import {
  BottomSheet,
  Button,
  chromeText,
  fonts,
  Icon,
  IconButton,
  radius,
  size,
  space,
  Tappable,
  type,
  useTheme,
} from '../../../theme';
import { vocabularyHint } from '../../settings/hintWording';
import type { TranscriptLine } from './LineActions';

export interface WriteAsSheetProps {
  // The line the person long-pressed, which prefills the heard-as field. Null when the sheet is closed.
  line: TranscriptLine | null;
  serverId: string | undefined;
  onClose: () => void;
}

// How long heard as must stay unchanged before the other recordings are counted.
const settleMs = 400;

const blankWriteAs = 'Write the word the way it should appear.';
const forbidden = "Only admins can change the server's vocabulary.";

// P13: the Write as sheet: heard as, write as, and the other recordings it would fix (D20).
export const WriteAsSheet = (props: WriteAsSheetProps) =>
  props.line ? <Sheet {...props} line={props.line} /> : null;

function Sheet({ line, serverId, onClose }: WriteAsSheetProps & { line: TranscriptLine }) {
  const { colors } = useTheme();
  const { api, models, syncVocabulary } = useServices();
  const adding = line.intent === 'add';
  const [heard, setHeard] = useState(adding ? '' : line.text);
  const [writeAs, setWriteAs] = useState(adding ? line.text : '');
  const [list, setList] = useState<VocabularyList>('mine');
  const [isAdmin, setIsAdmin] = useState(false);
  const [affected, setAffected] = useState<AffectedView | null>(null);
  const [cleanThis, setCleanThis] = useState(true);
  const [cleanOthers, setCleanOthers] = useState(true);
  const [fieldError, setFieldError] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const heardForm = heard.trim();

  // The server list is for admins; everyone else sees it locked.
  useEffect(() => {
    let current = true;
    api
      .me()
      .then((me) => current && setIsAdmin(me.isAdmin))
      .catch(() => current && setIsAdmin(false));
    return () => {
      current = false;
    };
  }, [api]);

  // The affected count loads once heard as stops changing.
  useEffect(() => {
    setAffected(null);
    if (!heardForm || !serverId) return;
    let current = true;
    const timer = setTimeout(() => {
      api
        .getAffected([heardForm], serverId)
        .then((result) => current && setAffected(result))
        .catch(() => current && setAffected(null));
    }, settleMs);
    return () => {
      current = false;
      clearTimeout(timer);
    };
  }, [api, heardForm, serverId]);

  const save = async () => {
    if (saving) return;
    const word = writeAs.trim();
    if (!word) {
      setFieldError(blankWriteAs);
      return;
    }
    setFieldError(null);
    setError(null);
    setSaving(true);
    const cleanUpRecordingIds: string[] = [];
    if (heardForm && serverId && cleanThis) cleanUpRecordingIds.push(serverId);
    if (heardForm && cleanOthers && affected) cleanUpRecordingIds.push(...affected.recordingIds);
    try {
      await api.addTerm({
        list,
        writeAs: word,
        heardAs: heardForm ? [heardForm] : [],
        note: null,
        source: 'transcript',
        fromRecordingId: serverId ?? null,
        cleanUpRecordingIds,
      });
    } catch (e) {
      setError(saveError(e));
      setSaving(false);
      return;
    }
    try {
      await syncVocabulary();
    } catch {
      // The word is saved; the phone gets it on its next sync.
    }
    setSaving(false);
    onClose();
  };

  const hint = vocabularyHint(models.selectedId());
  const others = affected?.count ?? 0;

  // S3: the title row carries the close button; the sheet itself is sized by BottomSheet with the keyboard behaviour.
  return (
    <BottomSheet open onClose={onClose} keyboard testID="write-as-sheet">
      <View style={styles.content}>
        <View style={styles.titleRow}>
          <Text
            accessibilityRole="header"
            {...chromeText}
            style={[type.title, styles.titleText, { color: colors.ink }]}
          >
            {adding ? 'Add to vocabulary' : 'Always write as'}
          </Text>
          <IconButton icon="close" accessibilityLabel="Close" onPress={onClose} />
        </View>

        <Text style={[type.small, styles.label, { color: colors.ink }]}>Heard as</Text>
        <BottomSheetTextInput
          accessibilityLabel="Heard as"
          value={heard}
          onChangeText={setHeard}
          placeholderTextColor={colors.inkMuted}
          style={[styles.input, { color: colors.ink, borderColor: colors.edgeStrong }]}
        />

        <Text style={[type.small, styles.label, { color: colors.ink }]}>Write as</Text>
        <BottomSheetTextInput
          accessibilityLabel="Write as"
          value={writeAs}
          onChangeText={(text) => {
            setWriteAs(text);
            setFieldError(null);
          }}
          placeholderTextColor={colors.inkMuted}
          style={[
            styles.input,
            { color: colors.ink, borderColor: fieldError ? colors.danger : colors.edgeStrong },
          ]}
        />
        {fieldError ? (
          <Text
            accessibilityRole="alert"
            style={[type.small, { color: colors.danger, fontFamily: fonts.medium }]}
          >
            {fieldError}
          </Text>
        ) : null}

        <Text style={[type.small, styles.label, { color: colors.ink }]}>Save to</Text>
        <View style={[styles.segmented, { borderColor: colors.edgeStrong }]}>
          <Tappable
            shape="row"
            accessibilityRole="radio"
            accessibilityState={{ selected: list === 'mine' }}
            accessibilityLabel="My vocabulary"
            haptic="selection"
            onPress={() => setList('mine')}
            style={[styles.segment, list === 'mine' && { backgroundColor: colors.ink }]}
          >
            <Text
              {...chromeText}
              style={[
                type.body,
                { fontFamily: fonts.semibold, color: list === 'mine' ? colors.panel : colors.ink },
              ]}
            >
              My vocabulary
            </Text>
          </Tappable>
          <Tappable
            shape="row"
            accessibilityRole="radio"
            accessibilityState={{ selected: list === 'server', disabled: !isAdmin }}
            accessibilityLabel={isAdmin ? 'Server' : 'Server, admins only'}
            haptic="selection"
            disabled={!isAdmin}
            onPress={() => setList('server')}
            style={[styles.segment, list === 'server' && { backgroundColor: colors.ink }]}
          >
            {!isAdmin ? (
              <View testID="write-as-server-lock" style={styles.lock}>
                <Icon name="lock" color={colors.ink} size={18} />
              </View>
            ) : null}
            <Text
              {...chromeText}
              style={[
                type.body,
                {
                  fontFamily: fonts.semibold,
                  color: list === 'server' ? colors.panel : colors.ink,
                  opacity: isAdmin ? 1 : 0.5,
                },
              ]}
            >
              {isAdmin ? 'Server' : 'Server · admins'}
            </Text>
          </Tappable>
        </View>

        {heardForm && serverId ? (
          <>
            <Check
              label="Clean up this recording again"
              checked={cleanThis}
              onToggle={() => setCleanThis((v) => !v)}
            />
            {others > 0 ? (
              <Check
                label={`And ${others} ${others === 1 ? 'other' : 'others'} that say “${heardForm}”`}
                checked={cleanOthers}
                onToggle={() => setCleanOthers((v) => !v)}
              />
            ) : null}
          </>
        ) : null}

        <Text style={[type.small, { color: colors.inkMuted }]}>{hint}</Text>

        {error ? (
          <Text
            accessibilityRole="alert"
            style={[type.small, { color: colors.danger, fontFamily: fonts.medium }]}
          >
            {error}
          </Text>
        ) : null}

        <Button variant="primary" label="Save" busy={saving} onPress={() => void save()} />
      </View>
    </BottomSheet>
  );
}

function Check({
  label,
  checked,
  onToggle,
}: {
  label: string;
  checked: boolean;
  onToggle: () => void;
}) {
  const { colors } = useTheme();
  return (
    <Tappable
      shape="row"
      accessibilityRole="checkbox"
      accessibilityState={{ checked }}
      accessibilityLabel={label}
      haptic="selection"
      onPress={onToggle}
      style={styles.check}
    >
      <View
        style={[
          styles.box,
          { borderColor: colors.edgeStrong, backgroundColor: checked ? colors.ink : colors.panel },
        ]}
      >
        {checked ? <Icon name="check" color={colors.panel} size={size.chip - space.m} /> : null}
      </View>
      <Text style={[type.body, styles.checkText, { color: colors.ink }]}>{label}</Text>
    </Tappable>
  );
}

// The sheet stays open on every failure, so each one needs a sentence.
function saveError(e: unknown): string {
  if (e instanceof ApiFailure) {
    if (e.kind === 'offline')
      return "No connection to the server. Try again when you're back online.";
    if (e.status === 403) return forbidden;
    if (e.status === 400) return "The server didn't accept those words. Check them and try again.";
  }
  return "Couldn't save that word. Try again.";
}

const styles = StyleSheet.create({
  content: { paddingHorizontal: space.edge, gap: space.s },
  titleRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  titleText: { flex: 1 },
  label: { fontFamily: fonts.bold },
  input: {
    ...type.body,
    height: size.button,
    borderWidth: 1,
    borderRadius: radius.control, // S3
    paddingHorizontal: space.m,
  },
  segmented: {
    flexDirection: 'row',
    borderWidth: 1,
    borderRadius: radius.control,
    overflow: 'hidden',
  },
  segment: {
    flex: 1,
    height: size.button,
    flexDirection: 'row',
    gap: space.xs,
    alignItems: 'center',
    justifyContent: 'center',
  },
  lock: { opacity: 0.5 },
  check: { flexDirection: 'row', alignItems: 'center', gap: space.m, minHeight: size.touchTarget },
  box: {
    width: size.chip - space.xs,
    height: size.chip - space.xs,
    borderRadius: space.s,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  checkText: { flex: 1 },
});
