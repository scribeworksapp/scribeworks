import { useAudioPlayer, useAudioPlayerStatus } from 'expo-audio';
import { useEffect, useRef, useState, type FC } from 'react';
import { BottomSheetTextInput } from '@gorhom/bottom-sheet';
import { StyleSheet, Text, View } from 'react-native';
import type { SpeakerNameSuggestion, SpeakerRow } from '../../../core/speakers/SpeakersApi';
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
    <BottomSheet open onClose={close} keyboard scroll testID="name-speaker-sheet">
      <View style={styles.content}>
        <View style={styles.titleRow}>
          <SpeakerAvatar row={speaker} size={size.touchTarget} />
          <Text
            accessibilityRole="header"
            {...chromeText}
            style={[type.title, styles.title, { color: colors.ink }]}
          >
            {title}
          </Text>
          <IconButton icon="close" accessibilityLabel="Close" onPress={close} />
        </View>

        {samples.map((sample, index) => (
          <View
            key={`${sample.startMs}-${sample.endMs}`}
            style={[styles.sample, { backgroundColor: colors.ground, borderColor: colors.edge }]}
          >
            {hasAudio ? (
              <Tappable
                shape="icon"
                accessibilityRole="button"
                accessibilityLabel={
                  playing === index ? `Pause sample ${index + 1}` : `Play sample ${index + 1}`
                }
                style={styles.playHit}
                onPress={() => void play(index)}
              >
                <View style={[styles.playButton, { backgroundColor: colors.ink }]}>
                  <Icon
                    name={playing === index ? 'pause' : 'play'}
                    color={colors.panel}
                    size={20}
                  />
                </View>
              </Tappable>
            ) : null}
            <View style={styles.grow}>
              <Text style={[type.body, { color: colors.ink }]}>“{sample.text}”</Text>
              <Text style={[type.meta, { color: colors.inkMuted }]}>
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
              <Tappable
                key={s.name}
                shape="row"
                accessibilityRole="button"
                accessibilityLabel={`Use ${s.name}`}
                haptic="selection"
                style={[styles.suggestion, { borderColor: colors.edge }]}
                pressedStyle={{ backgroundColor: colors.edge }}
                onPress={() => setText(s.name)}
              >
                <Text style={[type.body, { color: colors.ink, fontFamily: fonts.semibold }]}>
                  {s.name}
                </Text>
                <Text style={[type.meta, { color: colors.inkMuted }]}>{s.usedLabel}</Text>
              </Tappable>
            ))}
          </View>
        ) : null}

        <BottomSheetTextInput
          accessibilityLabel="Speaker name"
          placeholder="Or type a name"
          placeholderTextColor={colors.inkMuted}
          value={text}
          onChangeText={setText}
          autoCapitalize="words"
          style={[styles.input, { color: colors.ink, borderColor: colors.edgeStrong }]}
        />

        {failed ? (
          <Text
            accessibilityRole="alert"
            style={[type.small, { color: colors.danger, fontFamily: fonts.medium }]}
          >
            Could not save that name. Try again.
          </Text>
        ) : null}

        <Button
          variant="primary"
          label={valid ? `Name ${name}` : 'Name'}
          disabled={!valid}
          busy={saving}
          onPress={() => void save()}
        />
      </View>
    </BottomSheet>
  );
}

const styles = StyleSheet.create({
  content: { paddingHorizontal: space.edge, gap: space.s },
  titleRow: { flexDirection: 'row', alignItems: 'center', gap: space.m },
  title: { flex: 1 },
  sample: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.m,
    padding: space.m,
    borderWidth: 1,
    borderRadius: radius.card,
  },
  // The fill is a View inside the Tappable: on Android a borderless ripple replaces the pressable's background.
  playHit: { width: size.touchTarget, height: size.touchTarget },
  playButton: {
    width: size.touchTarget,
    height: size.touchTarget,
    borderRadius: radius.pill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  grow: { flex: 1 },
  list: { borderWidth: 1, borderRadius: radius.card, overflow: 'hidden' },
  suggestion: { minHeight: size.listRow2, padding: space.m, borderTopWidth: 1 },
  input: {
    ...type.body,
    height: size.button,
    borderWidth: 1,
    borderRadius: radius.control, // S3
    paddingHorizontal: space.m,
  },
});
