import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { serverSpeakersShown } from '../../../core/speakers/serverSpeakersShown';
import { FlatList, StyleSheet, Text, View, type ListRenderItem } from 'react-native';
import type { LocalRecording, Segment, SpeakerTurn } from '../../../core/recordings/types';
import { chromeText, fonts, Icon, space, Tappable, type, useTheme } from '../../../theme';
import { useServices } from '../../../services/ServicesProvider';
import { YouMark } from '../../voice/YouMark';
import { NameSpeakerSheet } from './NameSpeakerSheet';
import { numberOfSpeakerId, phoneSpeakerRows } from './phoneSpeakerRows';
import { PeopleSheet } from './PeopleSheet';
import { SpeakerChips } from './SpeakerChips';
import { SpeakerTurn as SpeakerTurnView } from './SpeakerTurns';
import { useSpeakers } from './useSpeakers';
import { buildTurns, type Turn } from './turns';
import { activeSegmentIndex } from '../segmentLogic';
import { subscribeWhileShown } from '../../subscribeWhileShown';

export interface PhoneSpeakersPanelProps {
  rec: LocalRecording;
  // Plays the recording from a line; left out, taps on lines do nothing.
  onSeek?(ms: number): void;
  // Where the player is, so the line being played is highlighted.
  playheadMs?: number;
  // Tells the screen whether the panel is showing lines, so it can leave its own list out.
  onShowing?(showing: boolean): void;
}

// The speakers the phone found, shown before the server has any (P3). Nothing shows until the run is done (D11: there
// is no People picker before or during it) or once the server's own speakers are on the screen.
export function PhoneSpeakersPanel({
  rec,
  onSeek,
  playheadMs,
  onShowing,
}: PhoneSpeakersPanelProps) {
  const found = rec.speakers?.state === 'done' && rec.speakers.where === 'phone';
  // The server's view only matters once the audio is up; until then there is nothing to read.
  const server = useSpeakers(rec.audioUploaded ? rec.serverId : undefined, rec.audioUploaded);
  const open = found && !serverSpeakersShown(server.state, server.view?.speakers.rows.length ?? 0);
  useEffect(() => {
    if (!open) onShowing?.(false);
  }, [open, onShowing]);
  if (!open) return null;
  return <Panel rec={rec} onSeek={onSeek} playheadMs={playheadMs} onShowing={onShowing} />;
}

function Panel({ rec, onSeek, playheadMs, onShowing }: PhoneSpeakersPanelProps) {
  const { colors } = useTheme();
  const { repo, speakers, speakerRerun } = useServices();
  const [data, setData] = useState<{ segments: Segment[]; turns: SpeakerTurn[] } | null>(null);
  const [changing, setChanging] = useState(false);
  const [namingNumber, setNamingNumber] = useState<number | null>(null);

  useEffect(() => {
    let live = true;
    const load = () =>
      void Promise.all([repo.segments(rec.id), repo.turns(rec.id)]).then(([segments, turns]) => {
        if (live) setData({ segments, turns });
      });
    load();
    const off = subscribeWhileShown(repo.subscribe, load);
    return () => {
      live = false;
      off();
    };
  }, [repo, rec.id]);

  const names = rec.speakers?.names;
  const ownerNumber = rec.speakers?.owner?.number;
  const view = useMemo(
    () => (data ? phoneSpeakerRows(data.segments, data.turns, names ?? {}, ownerNumber) : null),
    [data, names, ownerNumber],
  );
  const turns = useMemo(() => (view ? buildTurns(view.segments) : []), [view]);
  const longestMs = view ? view.segments.reduce((m, l) => Math.max(m, l.startMs), 0) : 0;
  const playingIndex =
    view && playheadMs !== undefined ? activeSegmentIndex(view.segments, playheadMs) : -1;

  // Names ride in the upload, so they can only be given before it (P4).
  const canName = !rec.serverId;
  const saveName = useCallback(
    async (name: string) => {
      if (namingNumber === null || !rec.speakers) return;
      await repo.update(rec.id, {
        speakers: { ...rec.speakers, names: { ...rec.speakers.names, [namingNumber]: name } },
      });
      setNamingNumber(null);
    },
    [repo, rec.id, rec.speakers, namingNumber],
  );

  // The playhead and onSeek change on every player report: the lines read the latest through this ref, so renderItem
  // only changes when the playing line does and only that turn re-renders.
  const latestSeek = useRef(onSeek);
  latestSeek.current = onSeek;
  const seek = useCallback((ms: number) => latestSeek.current?.(ms), []);
  const pickName = useCallback((id: string) => setNamingNumber(numberOfSpeakerId(id)), []);
  const rows = view?.rows;
  const renderItem = useCallback<ListRenderItem<Turn>>(
    ({ item, index }) => {
      const row = rows?.find((r) => r.id === item.speakerId);
      // The mark sits on the owner's first turn only.
      const first = turns.findIndex((t) => t.speakerId === item.speakerId) === index;
      return (
        <SpeakerTurnView
          turn={item}
          row={row}
          badge={row && first ? <YouMark row={row} /> : undefined}
          playingIndex={item.lines.some((l) => l.index === playingIndex) ? playingIndex : -1}
          longestMs={longestMs}
          onSeek={seek}
          onName={canName ? pickName : undefined}
        />
      );
    },
    [rows, turns, playingIndex, longestMs, seek, canName, pickName],
  );

  const showing = !!view && view.rows.length > 0;
  useEffect(() => {
    onShowing?.(showing);
    return () => onShowing?.(false);
  }, [showing, onShowing]);

  if (!view || view.rows.length === 0) return null;
  const count = view.rows.length;
  const canChange = speakerRerun.where(rec) !== 'none';
  const naming = view.rows.find((r) => r.number === namingNumber) ?? null;

  return (
    <View testID="phone-speakers-panel" style={styles.panel}>
      {/* The lines scroll, with the chips and the Found line above them; the screen's own list is left out. */}
      <FlatList
        testID="phone-speakers-lines"
        data={turns}
        keyExtractor={(t) => String(t.startMs)}
        extraData={playingIndex}
        renderItem={renderItem}
        contentContainerStyle={styles.lines}
        ListHeaderComponent={
          <View style={styles.header}>
            {count > 1 ? <SpeakerChips rows={view.rows} onPick={() => undefined} wrap /> : null}
            <View style={styles.found}>
              <Icon name="phone" color={colors.inkMuted} size={18} />
              <Text style={[type.transcript, { color: colors.inkMuted }]}>
                {`Found on this phone · ${count === 1 ? '1 person' : `${count} people`}`}
              </Text>
              {canChange ? (
                <Text style={[type.transcript, { color: colors.inkMuted }]}>·</Text>
              ) : null}
              {canChange ? (
                <Tappable
                  testID="change-people"
                  accessibilityRole="button"
                  accessibilityLabel="Change the number of people"
                  onPress={() => setChanging(true)}
                >
                  <Text
                    {...chromeText}
                    style={[type.transcript, { color: colors.signalText, fontFamily: fonts.bold }]}
                  >
                    Change
                  </Text>
                </Tappable>
              ) : null}
            </View>
          </View>
        }
      />
      {changing ? <PeopleSheet rec={rec} onClose={() => setChanging(false)} /> : null}
      <NameSpeakerSheet
        speaker={naming}
        audio={{ localUri: rec.audioUri, remoteUrl: null }}
        names={(prefix) => speakers.names(prefix)}
        onSave={saveName}
        onClose={() => setNamingNumber(null)}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  panel: { flex: 1 },
  lines: { gap: space.s },
  // The server's chip row keeps the same space above it, so neither touches the status line or the banner.
  header: { gap: space.s, paddingTop: space.s },
  found: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: space.s,
  },
});
