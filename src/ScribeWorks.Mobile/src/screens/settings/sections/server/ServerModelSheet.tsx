import { useCallback, useEffect, useRef, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { onCodes } from '../../../../core/languages/list';
import type {
  SpeechModelOption,
  TranscriptionOptions,
} from '../../../../core/transcription/TranscriptionApi';
import { useServices } from '../../../../services/ServicesProvider';
import { BottomSheet, chromeText, fonts, space, type, useTheme } from '../../../../theme';
import { useModelStore } from '../modelControls';
import { CloudConsentSheet } from './CloudConsentSheet';
import { ServerModelChoice } from './ServerModelChoice';
import {
  cloudGroupTitle,
  pickerGroups,
  providerIdOf,
  serverGroupTitle,
  sheetNote,
  sheetTitle,
  subtitle,
  type PickerRow,
} from './serverPicker';

export interface ServerModelSheetProps {
  open: boolean;
  onClose: () => void;
  // What the server offers, and the ref this person has picked (null = the server's default).
  options: TranscriptionOptions;
  selected: string | null;
  // The person picked a model. A cloud model that needs consent opens the consent sheet first, and is passed on only after
  // the server has saved the person's OK for its provider.
  onPick: (model: SpeechModelOption) => void;
}

// The sheet that lists the models the server offers, on the server and in the cloud. Whether to ask for consent comes
// from the server's own answer for this person (needsConsent), never from what is kept on the phone.
export function ServerModelSheet({
  open,
  onClose,
  options,
  selected,
  onPick,
}: ServerModelSheetProps) {
  const { colors } = useTheme();
  const { transcriptionApi, transcriptionOptions } = useServices();
  const models = useModelStore();
  const [asking, setAsking] = useState<SpeechModelOption | null>(null);
  // Bumped by anything that ends the question: a dismissal, a decline, the sheet closing or leaving the screen. An answer that arrives after it
  // picks nothing.
  const round = useRef(0);
  const cancel = useCallback(() => {
    round.current += 1;
    setAsking(null);
  }, []);
  useEffect(() => {
    if (!open) cancel();
  }, [open, cancel]);
  useEffect(
    () => () => {
      round.current += 1;
    },
    [],
  );

  const on = onCodes(models.languages());
  const groups = pickerGroups(options, on);
  const intro = subtitle(on);

  const choose = (model: SpeechModelOption) => {
    if (model.where === 'cloud' && model.needsConsent) {
      setAsking(model);
      return;
    }
    onPick(model);
  };

  const agree = async (model: SpeechModelOption) => {
    const mine = round.current;
    const providerId = providerIdOf(model.ref);
    // The OK is saved first. If the app stops between the two steps, nothing was sent that the person didn't agree to.
    await transcriptionApi.giveConsent(providerId);
    // The answer carries the new needsConsent, but the store only takes what it reads itself. Read once, and once more if a
    // read that began before the OK is what came back.
    const stale = () =>
      transcriptionOptions.get()?.models.some((m) => m.ref === model.ref && m.needsConsent);
    try {
      await transcriptionOptions.refresh();
      if (stale()) await transcriptionOptions.refresh();
    } catch {
      // The OK is saved either way; the next read shows it.
    }
    if (mine !== round.current) return;
    setAsking(null);
    onPick(model);
  };

  const renderGroup = (title: string, rows: PickerRow[]) =>
    rows.length === 0 ? null : (
      <View key={title}>
        <Text
          accessibilityRole="header"
          {...chromeText}
          style={[type.small, styles.groupTitle, { color: colors.inkMuted }]}
        >
          {title.toUpperCase()}
        </Text>
        <View style={[styles.card, { borderColor: colors.edge, backgroundColor: colors.panel }]}>
          {rows.map((row, i) => (
            <ServerModelChoice
              key={row.model.ref}
              row={row}
              first={i === 0}
              selected={row.model.ref === selected}
              onPress={() => choose(row.model)}
            />
          ))}
        </View>
      </View>
    );

  const hasServerModel = groups.server.length > 0;
  return (
    <>
      <BottomSheet
        open={open && asking === null}
        onClose={onClose}
        title={sheetTitle}
        scroll
        testID="server-model-sheet"
      >
        {intro ? (
          <Text style={[type.body, styles.intro, { color: colors.ink }]}>{intro}</Text>
        ) : null}
        {renderGroup(serverGroupTitle, groups.server)}
        {renderGroup(cloudGroupTitle, groups.cloud)}
        <Text style={[type.small, styles.note, { color: colors.inkMuted }]}>{sheetNote}</Text>
      </BottomSheet>
      {asking ? (
        <CloudConsentSheet
          open={open}
          onClose={() => {
            cancel();
            onClose();
          }}
          model={asking}
          onAgree={() => agree(asking)}
          onUseServerModel={hasServerModel ? cancel : undefined}
        />
      ) : null}
    </>
  );
}

const styles = StyleSheet.create({
  intro: { paddingHorizontal: space.edge, paddingBottom: space.m },
  groupTitle: {
    paddingHorizontal: space.edge,
    paddingTop: space.m,
    paddingBottom: space.s,
    fontFamily: fonts.bold,
    letterSpacing: 1,
  },
  card: { borderTopWidth: 1, borderBottomWidth: 1, overflow: 'hidden' },
  note: { paddingHorizontal: space.edge, paddingVertical: space.m },
});
