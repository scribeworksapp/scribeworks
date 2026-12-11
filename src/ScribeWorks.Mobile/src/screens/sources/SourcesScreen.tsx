/* eslint-disable scribeworks/no-raw-pressable, scribeworks/no-raw-font-size -- SCR-1133: removed when this file is brought into line */
import { useRouter } from 'expo-router';
import { Children, Fragment, useEffect, useState, type ReactNode } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { defaultTitle } from '../../core/recordings/defaultTitle';
import type { RecordingSource } from '../../core/sources/types';
import { useServices } from '../../services/ServicesProvider';
import { UnreadableAudioError } from '../../sources/file/fileSource';
import { addCapturedFile } from '../../sources/file/shareIntake';
import { useFileSource } from '../../sources/file/useFileSource';
import { fonts, Icon, useTheme, type IconName, type ThemeColors } from '../../theme';
import { screenTestIds } from '../screenTestIds';

const sourceIcons: Record<RecordingSource['kind'], IconName> = {
  mic: 'mic',
  file: 'share',
  plaud: 'device',
};

// What v1 does not do yet: shown, not tappable.
const later: { key: string; name: string; description?: string; icon: IconName }[] = [
  {
    key: 'recorders',
    name: 'Other recorders',
    description: 'Bluetooth and USB voice recorders',
    icon: 'device',
  },
  {
    key: 'folder',
    name: 'Watched folder',
    description: 'Pick up new audio from a folder',
    icon: 'folder',
  },
  { key: 'cloud', name: 'Cloud accounts', icon: 'cloud' },
];

// P5: every way to bring audio in (D6). The phone mic and Plaud open their screens; the file row opens the picker.
export function SourcesScreen() {
  const { colors } = useTheme();
  const router = useRouter();
  const { sources, deviceSources, repo, pipeline } = useServices();
  const [, rerender] = useState(0);
  // A recorder paired on the connect screen shows up here without reopening it.
  useEffect(() => deviceSources.subscribe(() => rerender((n) => n + 1)), [deviceSources]);
  const files = useFileSource();
  const [error, setError] = useState<string | null>(null);

  async function importFile() {
    setError(null);
    try {
      const audio = await files.pick();
      if (!audio) return;
      const title = defaultTitle(audio.sourceName, audio.recordedAt);
      const { recording, created } = await addCapturedFile(repo, files, audio, title);
      if (created) {
        pipeline.kick();
        router.push({ pathname: '/recording/[id]', params: { id: recording.id } });
      } else {
        router.push({
          pathname: '/recording/[id]',
          params: { id: recording.id, notice: 'already-added' },
        });
      }
    } catch (e) {
      setError(
        e instanceof UnreadableAudioError ? e.message : 'That file could not be added. Try again.',
      );
    }
  }

  function open(source: RecordingSource) {
    if (source.kind === 'file') void importFile();
    else router.push(source.route as never);
  }

  const all = sources.list();
  const connected = all.filter((source) => source.kind !== 'plaud');
  const addable = all.filter((source) => source.kind === 'plaud');

  return (
    <ScrollView
      style={{ backgroundColor: colors.ground }}
      contentContainerStyle={styles.content}
      testID={screenTestIds.sources}
    >
      <Text style={[styles.heading, { color: colors.ink }]}>Sources</Text>
      {error && (
        <Text testID="sources-error" style={{ color: colors.danger }}>
          {error}
        </Text>
      )}
      <SectionTitle colors={colors}>CONNECTED</SectionTitle>
      <Card colors={colors}>
        {deviceSources.list().map((device) => (
          <Row
            key={device.id}
            testID={`device-${device.id}`}
            colors={colors}
            icon="device"
            title={device.name}
            description="Bluetooth · copies in background"
            onPress={() => router.push(`/plaud/${device.id}` as never)}
          />
        ))}
        {connected.map((source) => (
          <Row
            key={source.kind}
            testID={`source-${source.kind}`}
            colors={colors}
            icon={sourceIcons[source.kind]}
            title={source.name}
            description={source.description}
            onPress={() => open(source)}
          />
        ))}
      </Card>
      <SectionTitle colors={colors}>ADD A SOURCE</SectionTitle>
      <Card colors={colors}>
        {addable.map((source) => (
          <Row
            key={source.kind}
            testID={`source-${source.kind}`}
            colors={colors}
            icon={sourceIcons[source.kind]}
            title={source.name}
            description={source.description}
            onPress={() => open(source)}
          />
        ))}
        {later.map((row) => (
          <Row
            key={row.key}
            testID={`source-later-${row.key}`}
            colors={colors}
            icon={row.icon}
            title={row.name}
            description={row.description}
            muted
          />
        ))}
      </Card>
    </ScrollView>
  );
}

function SectionTitle({ colors, children }: { colors: ThemeColors; children: string }) {
  return <Text style={[styles.section, { color: colors.inkMuted }]}>{children}</Text>;
}

function Card({ colors, children }: { colors: ThemeColors; children: ReactNode }) {
  return (
    <View style={[styles.card, { backgroundColor: colors.panel, borderColor: colors.edge }]}>
      {Children.toArray(children).map((child, index) => (
        <Fragment key={index}>
          {index > 0 && <View style={{ height: 1, backgroundColor: colors.edge }} />}
          {child}
        </Fragment>
      ))}
    </View>
  );
}

// A tappable row has a chevron; a Later row is muted, says Later and does nothing.
function Row(props: {
  colors: ThemeColors;
  testID: string;
  icon: IconName;
  title: string;
  description?: string;
  onPress?: () => void;
  muted?: boolean;
}) {
  const { colors, muted } = props;
  return (
    <Pressable
      testID={props.testID}
      accessibilityRole={props.onPress ? 'button' : undefined}
      disabled={!props.onPress}
      onPress={props.onPress}
      style={styles.row}
    >
      <Icon name={props.icon} color={muted ? colors.inkFaint : colors.inkMuted} size={26} />
      <View style={styles.text}>
        <Text style={[styles.title, { color: muted ? colors.inkFaint : colors.ink }]}>
          {props.title}
        </Text>
        {props.description && (
          <Text style={[styles.description, { color: muted ? colors.inkFaint : colors.inkMuted }]}>
            {props.description}
          </Text>
        )}
      </View>
      {muted ? (
        <Text style={[styles.description, { color: colors.inkFaint }]}>Later</Text>
      ) : (
        <Icon name="forward" color={colors.inkMuted} size={22} />
      )}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  content: { paddingHorizontal: 24, paddingBottom: 24, gap: 12 },
  heading: { fontSize: 36, fontFamily: fonts.bold, marginBottom: 20 },
  section: { fontSize: 13, fontFamily: fonts.semibold, letterSpacing: 1, marginTop: 8 },
  card: { borderWidth: 1, borderRadius: 20, overflow: 'hidden' },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 16,
    paddingHorizontal: 16,
    paddingVertical: 14,
  },
  text: { flex: 1, gap: 2 },
  title: { fontSize: 18, fontFamily: fonts.bold },
  description: { fontSize: 15, fontFamily: fonts.regular },
});
