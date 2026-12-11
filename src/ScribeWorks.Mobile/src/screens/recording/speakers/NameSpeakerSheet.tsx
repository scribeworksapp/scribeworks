/* eslint-disable scribeworks/no-raw-pressable, scribeworks/no-raw-modal, scribeworks/no-raw-font-size -- SCR-1133: removed when this file is brought into line */
import { useAudioPlayer, useAudioPlayerStatus } from 'expo-audio';
import { useEffect, useRef, useState, type FC } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { SpeakerNameSuggestion, SpeakerRow } from '../../../core/speakers/SpeakersApi';
import { fonts, Icon, useTheme } from '../../../theme';
import { sampleSource } from './sampleSource';
import { SpeakerAvatar } from './SpeakerAvatar';

export interface NameSpeakerSheetProps {
  // The speaker being named; null while the sheet is closed.
  speaker: SpeakerRow | null;
  audio: {
    localUri: string | null;
    remoteUrl: string | null;
  };
  names(prefix: string): Promise<SpeakerNameSuggestion[]>;
  // Rejects with the ApiFailure when the server refuses or can't be reached; the sheet decides what to show.
  onSave(name: string): Promise<void>;
  onClose(): void;
  // Refreshes sign-in headers immediately before streaming remote samples; null skips remote playback.
  prepareRemotePlay?: () => Promise<Record<string, string> | null>;
}

const maxNameLength = 100;
const maxSamples = 3;

export const NameSpeakerSheet: FC<NameSpeakerSheetProps> = (props) =>
  props.speaker ? <Sheet {...props} speaker={props.speaker} /> : null;

function Sheet({
  speaker,
  audio,
  names,
  onSave,
  onClose,
  prepareRemotePlay,
}: NameSpeakerSheetProps & { speaker: SpeakerRow }) {
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const [text, setText] = useState(speaker.name ?? '');
  const [suggestions, setSuggestions] = useState<SpeakerNameSuggestion[]>([]);
  const [saving, setSaving] = useState(false);
  const [failed, setFailed] = useState(false);
  const latest = useRef(0);

  const name = text.trim();
  const valid = name.length > 0 && name.length <= maxNameLength;
  const samples = speaker.samples.slice(0, maxSamples);
  const hasAudio = Boolean(audio.localUri || audio.remoteUrl);
  // A different source gives a different player, so the source stays the phone's own copy (or none) and the server's
  // audio is loaded into this player with fresh headers each time a sample plays.
  const player = useAudioPlayer(audio.localUri);
  const status = useAudioPlayerStatus(player);
  const [playing, setPlaying] = useState<number | null>(null);
  // The player's time can still be where the last sample stopped for a moment after a seek. A sample only counts as
  // finished once the time has been seen before its end, so an old position never stops it at once.
  const armed = useRef(false);
  // The player is released when the sheet closes; nothing may touch it after an await once that has happened.
  const open = useRef(true);
  useEffect(() => {
    open.current = true;
    return () => {
      open.current = false;
    };
  }, []);

  const startSample = async (index: number) => {
    armed.current = false;
    await player.seekTo(samples[index].startMs / 1000);
    if (!open.current) return;
    player.play();
    setPlaying(index);
  };

  // Stop a sample at its end.
  useEffect(() => {
    if (playing === null) return;
    const atMs = status.currentTime * 1000;
    if (atMs < samples[playing].endMs) armed.current = true;
    else if (armed.current) {
      player.pause();
      setPlaying(null);
    }
  }, [status.currentTime, playing, samples, player]);

  const play = async (index: number) => {
    if (playing === index) {
      player.pause();
      setPlaying(null);
      return;
    }
    try {
      if (!audio.localUri) {
        const headers = prepareRemotePlay ? await prepareRemotePlay() : {};
        if (headers === null || !open.current) return;
        const remote = sampleSource(audio, headers);
        if (!remote) return;
        player.replace(remote);
      }
      await startSample(index);
    } catch {
      setPlaying(null);
    }
  };

  // Names you have used before; when the lookup fails the list is empty and typing still works.
  useEffect(() => {
    if (!name) return;
    const call = ++latest.current;
    names(name)
      .then((found) => {
        if (call === latest.current) setSuggestions(found);
      })
      .catch(() => {
        if (call === latest.current) setSuggestions([]);
      });
  }, [name, names]);

  const close = () => {
    player.pause();
    onClose();
  };

  const save = async () => {
    if (!valid || saving) return;
    setSaving(true);
    setFailed(false);
    try {
      await onSave(name);
    } catch {
      setFailed(true);
    } finally {
      setSaving(false);
    }
  };

  const title = speaker.name ? `Rename ${speaker.name}` : `Who is ${speaker.label}?`;

  return (
    <Modal visible transparent animationType="slide" onRequestClose={close}>
      <View style={styles.backdrop} testID="name-speaker-sheet">
        <Pressable
          accessibilityLabel="Close"
          accessibilityRole="button"
          style={StyleSheet.absoluteFill}
          onPress={close}
        />
        <View style={[styles.sheet, { backgroundColor: colors.panel, borderColor: colors.edge }]}>
          <View
            testID="sheet-grabber"
            style={[styles.grabber, { backgroundColor: colors.edgeStrong }]}
          />
          <ScrollView
            keyboardShouldPersistTaps="handled"
            contentContainerStyle={[styles.content, { paddingBottom: Math.max(insets.bottom, 16) }]}
          >
            <View style={styles.titleRow}>
              <SpeakerAvatar row={speaker} size={44} />
              <Text accessibilityRole="header" style={[styles.title, { color: colors.ink }]}>
                {title}
              </Text>
            </View>

            {samples.map((sample, index) => (
              <View
                key={`${sample.startMs}-${sample.endMs}`}
                style={[
                  styles.sample,
                  { backgroundColor: colors.ground, borderColor: colors.edge },
                ]}
              >
                {hasAudio ? (
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={
                      playing === index ? `Pause sample ${index + 1}` : `Play sample ${index + 1}`
                    }
                    style={[styles.playButton, { backgroundColor: colors.ink }]}
                    onPress={() => void play(index)}
                  >
                    <Icon
                      name={playing === index ? 'pause' : 'play'}
                      color={colors.panel}
                      size={22}
                    />
                  </Pressable>
                ) : null}
                <View style={styles.grow}>
                  <Text style={[styles.words, { color: colors.ink }]}>“{sample.text}”</Text>
                  <Text style={[styles.meta, { color: colors.inkMuted }]}>
                    {`Sample ${index + 1} of ${samples.length} · ${Math.max(
                      1,
                      Math.round((sample.endMs - sample.startMs) / 1000),
                    )} s`}
                  </Text>
                </View>
              </View>
            ))}

            {name.length > 0 && suggestions.length > 0 ? (
              <View style={[styles.list, { borderColor: colors.edge }]}>
                {suggestions.map((s) => (
                  <Pressable
                    key={s.name}
                    accessibilityRole="button"
                    accessibilityLabel={`Use ${s.name}`}
                    style={[styles.suggestion, { borderColor: colors.edge }]}
                    onPress={() => setText(s.name)}
                  >
                    <Text style={[styles.suggestionName, { color: colors.ink }]}>{s.name}</Text>
                    <Text style={[styles.meta, { color: colors.inkMuted }]}>{s.usedLabel}</Text>
                  </Pressable>
                ))}
              </View>
            ) : null}

            <TextInput
              accessibilityLabel="Speaker name"
              placeholder="Or type a name"
              placeholderTextColor={colors.inkMuted}
              value={text}
              onChangeText={setText}
              autoCapitalize="words"
              style={[styles.input, { color: colors.ink, borderColor: colors.edgeStrong }]}
            />

            {failed ? (
              <Text accessibilityRole="alert" style={[styles.error, { color: colors.danger }]}>
                Could not save that name. Try again.
              </Text>
            ) : null}

            <Pressable
              accessibilityRole="button"
              accessibilityLabel={valid ? `Name ${name}` : 'Name'}
              accessibilityState={{ disabled: !valid || saving }}
              disabled={!valid || saving}
              style={[
                styles.save,
                { backgroundColor: colors.signal, opacity: valid && !saving ? 1 : 0.5 },
              ]}
              onPress={() => void save()}
            >
              <Text style={[styles.saveText, { color: colors.signalInk }]}>
                {valid ? `Name ${name}` : 'Name'}
              </Text>
            </Pressable>
          </ScrollView>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, justifyContent: 'flex-end', backgroundColor: 'rgba(0,0,0,0.4)' },
  sheet: {
    maxHeight: '90%',
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    borderWidth: 1,
  },
  grabber: { alignSelf: 'center', width: 40, height: 5, borderRadius: 3, marginTop: 10 },
  content: { padding: 20, gap: 12 },
  titleRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  title: { flex: 1, fontFamily: fonts.bold, fontSize: 22 },
  sample: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    padding: 12,
    borderWidth: 1,
    borderRadius: 12,
  },
  playButton: {
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: 'center',
    justifyContent: 'center',
  },
  grow: { flex: 1 },
  words: { fontFamily: fonts.regular, fontSize: 17 },
  meta: { fontFamily: fonts.regular, fontSize: 15 },
  list: { borderWidth: 1, borderRadius: 12, overflow: 'hidden' },
  suggestion: { minHeight: 48, padding: 12, borderTopWidth: 1 },
  suggestionName: { fontFamily: fonts.semibold, fontSize: 18 },
  input: {
    minHeight: 52,
    borderWidth: 1,
    borderRadius: 12,
    paddingHorizontal: 16,
    fontSize: 18,
    fontFamily: fonts.regular,
  },
  error: { fontFamily: fonts.medium, fontSize: 16 },
  save: { minHeight: 52, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  saveText: { fontFamily: fonts.semibold, fontSize: 18 },
});
