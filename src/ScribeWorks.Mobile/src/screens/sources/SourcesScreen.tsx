import { useRouter } from 'expo-router';
import { Children, Fragment, useEffect, useState, type ReactNode } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { defaultTitle } from '../../core/recordings/defaultTitle';
import type { RecordingSource } from '../../core/sources/types';
import { useServices } from '../../services/ServicesProvider';
import { UnreadableAudioError } from '../../sources/file/fileSource';
import { addCapturedFile } from '../../sources/file/shareIntake';
import { useFileSource } from '../../sources/file/useFileSource';
import {
  ListRow,
  radius,
  ScreenHeading,
  SectionHeader,
  space,
  type,
  useTheme,
  type IconName,
  type ThemeColors,
} from '../../theme';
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
  const [importing, setImporting] = useState(false);

  async function importFile() {
    setError(null);
    setImporting(true);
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
    } finally {
      setImporting(false);
    }
  }

  function open(source: RecordingSource) {
    if (source.kind === 'file') void importFile();
    else router.push(source.route as never);
  }

  function sourceRow(source: RecordingSource) {
    return (
      <ListRow
        key={source.kind}
        testID={`source-${source.kind}`}
        icon={sourceIcons[source.kind]}
        title={source.name}
        detail={source.description}
        chevron={source.kind !== 'mic'}
        busy={source.kind === 'file' && importing}
        onPress={() => open(source)}
      />
    );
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
      <ScreenHeading title="Sources" />
      {error && (
        <Text testID="sources-error" style={[type.small, styles.error, { color: colors.danger }]}>
          {error}
        </Text>
      )}
      <SectionHeader label="Connected" />
      <Card colors={colors}>
        {deviceSources.list().map((device) => (
          <ListRow
            key={device.id}
            testID={`device-${device.id}`}
            icon="device"
            title={device.name}
            detail="Bluetooth · copies in background"
            chevron
            onPress={() => router.push(`/plaud/${device.id}` as never)}
          />
        ))}
        {connected.map(sourceRow)}
      </Card>
      <SectionHeader label="Add a source" />
      <Card colors={colors}>
        {addable.map(sourceRow)}
        {later.map((row) => (
          // What v1 does not do yet: muted, says Later and does nothing.
          <View key={row.key} style={styles.later}>
            <ListRow
              testID={`source-later-${row.key}`}
              icon={row.icon}
              title={row.name}
              detail={row.description}
              lines={row.description ? 2 : 1}
              value="Later"
            />
          </View>
        ))}
      </Card>
    </ScrollView>
  );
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

const styles = StyleSheet.create({
  content: { paddingBottom: space.xl },
  error: { paddingHorizontal: space.edge, paddingBottom: space.s },
  card: {
    marginHorizontal: space.edge,
    borderWidth: 1,
    borderRadius: radius.card,
    overflow: 'hidden',
  },
  later: { opacity: 0.55 },
});
