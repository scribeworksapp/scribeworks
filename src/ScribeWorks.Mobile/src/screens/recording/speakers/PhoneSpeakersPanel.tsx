/* eslint-disable scribeworks/no-raw-pressable, scribeworks/no-raw-font-size -- SCR-1133: removed when this file is brought into line */
import { useCallback, useEffect, useMemo, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import type { LocalRecording, Segment, SpeakerTurn } from '../../../core/recordings/types';
import { fonts, Icon, useTheme } from '../../../theme';
import { useServices } from '../../../services/ServicesProvider';
import { YouMark } from '../../voice/YouMark';
import { NameSpeakerSheet } from './NameSpeakerSheet';
import { numberOfSpeakerId, phoneSpeakerRows } from './phoneSpeakerRows';
import { PeopleSheet } from './PeopleSheet';
import { SpeakerChips } from './SpeakerChips';
import { SpeakerTurn as SpeakerTurnView } from './SpeakerTurns';
import { useSpeakers } from './useSpeakers';
import { buildTurns } from './turns';
import { activeSegmentIndex } from '../segmentLogic';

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
  const open = found && server.state !== 'done';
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
    const off = repo.subscribe(load);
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
      {count > 1 ? <SpeakerChips rows={view.rows} onPick={() => undefined} wrap /> : null}
      <View style={styles.found}>
        <Icon name="phone" color={colors.inkMuted} size={18} />
        <Text style={{ color: colors.inkMuted, fontFamily: fonts.regular, fontSize: 16 }}>
          {`Found on this phone · ${count === 1 ? '1 person' : `${count} people`}`}
        </Text>
        {canChange ? (
          <Text style={{ color: colors.inkMuted, fontFamily: fonts.regular, fontSize: 16 }}>·</Text>
        ) : null}
        {canChange ? (
          <Pressable
            testID="change-people"
            accessibilityRole="button"
            accessibilityLabel="Change the number of people"
            onPress={() => setChanging(true)}
          >
            <Text style={{ color: colors.signalText, fontFamily: fonts.bold, fontSize: 16 }}>
              Change
            </Text>
          </Pressable>
        ) : null}
      </View>
      {turns.map((turn, index) => {
        const row = view.rows.find((r) => r.id === turn.speakerId);
        // The mark sits on the owner's first turn only.
        const first = turns.findIndex((t) => t.speakerId === turn.speakerId) === index;
        return (
          <SpeakerTurnView
            key={turn.startMs}
            turn={turn}
            row={row}
            badge={row && first ? <YouMark row={row} /> : undefined}
            playingIndex={playingIndex}
            onSeek={onSeek ?? (() => undefined)}
            onName={canName ? (id) => setNamingNumber(numberOfSpeakerId(id)) : undefined}
          />
        );
      })}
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
  panel: { gap: 8 },
  found: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 6 },
});
