/* eslint-disable scribeworks/no-raw-pressable, scribeworks/no-raw-modal, scribeworks/no-raw-font-size -- SCR-1133: removed when this file is brought into line */
import { useEffect, useState } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { AffectedView, VocabularyList } from '../../../core/vocabulary/types';
import { ApiFailure } from '../../../core/upload/RecordingsApi';
import { useServices } from '../../../services/ServicesProvider';
import { fonts, Icon, useTheme } from '../../../theme';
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
  const insets = useSafeAreaInsets();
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

  return (
    <Modal visible transparent animationType="slide" onRequestClose={onClose}>
      <View style={styles.backdrop} testID="write-as-sheet">
        <Pressable
          accessibilityLabel="Close"
          accessibilityRole="button"
          style={StyleSheet.absoluteFill}
          onPress={onClose}
        />
        <View style={[styles.sheet, { backgroundColor: colors.panel, borderColor: colors.edge }]}>
          <ScrollView
            keyboardShouldPersistTaps="handled"
            contentContainerStyle={[styles.content, { paddingBottom: Math.max(insets.bottom, 16) }]}
          >
            <Text accessibilityRole="header" style={[styles.title, { color: colors.ink }]}>
              {adding ? 'Add to vocabulary' : 'Always write as'}
            </Text>

            <Text style={[styles.label, { color: colors.inkMuted }]}>Heard as</Text>
            <TextInput
              accessibilityLabel="Heard as"
              value={heard}
              onChangeText={setHeard}
              placeholderTextColor={colors.inkMuted}
              style={[styles.input, { color: colors.ink, borderColor: colors.edgeStrong }]}
            />

            <Text style={[styles.label, { color: colors.inkMuted }]}>Write as</Text>
            <TextInput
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
              <Text accessibilityRole="alert" style={[styles.error, { color: colors.danger }]}>
                {fieldError}
              </Text>
            ) : null}

            <Text style={[styles.label, { color: colors.inkMuted }]}>Save to</Text>
            <View style={[styles.segmented, { borderColor: colors.edgeStrong }]}>
              <Pressable
                accessibilityRole="radio"
                accessibilityState={{ selected: list === 'mine' }}
                accessibilityLabel="My vocabulary"
                onPress={() => setList('mine')}
                style={[styles.segment, list === 'mine' && { backgroundColor: colors.ink }]}
              >
                <Text
                  style={[
                    styles.segmentText,
                    { color: list === 'mine' ? colors.panel : colors.ink },
                  ]}
                >
                  My vocabulary
                </Text>
              </Pressable>
              <Pressable
                accessibilityRole="radio"
                accessibilityState={{ selected: list === 'server', disabled: !isAdmin }}
                accessibilityLabel={isAdmin ? 'Server' : 'Server, admins only'}
                disabled={!isAdmin}
                onPress={() => setList('server')}
                style={[styles.segment, list === 'server' && { backgroundColor: colors.ink }]}
              >
                {!isAdmin ? (
                  <View testID="write-as-server-lock" style={{ opacity: 0.5 }}>
                    <Icon name="lock" color={colors.ink} size={18} />
                  </View>
                ) : null}
                <Text
                  style={[
                    styles.segmentText,
                    {
                      color: list === 'server' ? colors.panel : colors.ink,
                      opacity: isAdmin ? 1 : 0.5,
                    },
                  ]}
                >
                  {isAdmin ? 'Server' : 'Server · admins'}
                </Text>
              </Pressable>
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

            <Text style={[styles.hint, { color: colors.inkMuted }]}>{hint}</Text>

            {error ? (
              <Text accessibilityRole="alert" style={[styles.error, { color: colors.danger }]}>
                {error}
              </Text>
            ) : null}

            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Save"
              disabled={saving}
              onPress={() => void save()}
              style={[styles.save, { backgroundColor: colors.signal, opacity: saving ? 0.6 : 1 }]}
            >
              <Text style={[styles.saveText, { color: colors.signalInk }]}>Save</Text>
            </Pressable>
          </ScrollView>
        </View>
      </View>
    </Modal>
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
    <Pressable
      accessibilityRole="checkbox"
      accessibilityState={{ checked }}
      accessibilityLabel={label}
      onPress={onToggle}
      style={styles.check}
    >
      <View
        style={[
          styles.box,
          { borderColor: colors.edgeStrong, backgroundColor: checked ? colors.ink : colors.panel },
        ]}
      >
        {checked ? <Icon name="check" color={colors.panel} size={18} /> : null}
      </View>
      <Text style={[styles.checkText, { color: colors.ink }]}>{label}</Text>
    </Pressable>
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
  backdrop: { flex: 1, justifyContent: 'flex-end', backgroundColor: 'rgba(0,0,0,0.4)' },
  sheet: { maxHeight: '90%', borderTopLeftRadius: 20, borderTopRightRadius: 20, borderWidth: 1 },
  content: { padding: 20, gap: 12 },
  title: { fontFamily: fonts.bold, fontSize: 24 },
  label: { fontFamily: fonts.semibold, fontSize: 17 },
  input: {
    minHeight: 52,
    borderWidth: 1,
    borderRadius: 12,
    paddingHorizontal: 16,
    fontSize: 18,
    fontFamily: fonts.regular,
  },
  segmented: { flexDirection: 'row', borderWidth: 1, borderRadius: 12, overflow: 'hidden' },
  segment: {
    flex: 1,
    minHeight: 52,
    flexDirection: 'row',
    gap: 6,
    alignItems: 'center',
    justifyContent: 'center',
  },
  segmentText: { fontFamily: fonts.semibold, fontSize: 17 },
  check: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 44 },
  box: {
    width: 28,
    height: 28,
    borderRadius: 8,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  checkText: { flex: 1, fontFamily: fonts.regular, fontSize: 17 },
  hint: { fontFamily: fonts.regular, fontSize: 16 },
  error: { fontFamily: fonts.medium, fontSize: 16 },
  save: { minHeight: 52, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  saveText: { fontFamily: fonts.semibold, fontSize: 18 },
});
