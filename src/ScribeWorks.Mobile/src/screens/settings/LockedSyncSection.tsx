/* eslint-disable scribeworks/no-raw-pressable, scribeworks/no-raw-font-size -- SCR-1133: removed when this file is brought into line */
import { useEffect, useState } from 'react';
import { AppState, Platform, Pressable, StyleSheet, Switch, Text, View } from 'react-native';
import { useServices } from '../../services/ServicesProvider';
import { fonts, Icon, useTheme } from '../../theme';
import { settingsSectionTestIds } from '../screenTestIds';

// Settings › While the phone is locked: whether recordings transcribe and upload with the screen off, whether that
// waits for a charger, and a read-only row for whether the system lets the lock-screen card show.
export function LockedSyncSection() {
  const { colors, scheme } = useTheme();
  const { lockedSyncSettings, lockedSync } = useServices();
  const [, rerender] = useState(0);
  const [cardAllowed, setCardAllowed] = useState<boolean | null>(null);
  useEffect(() => lockedSyncSettings.subscribe(() => rerender((n) => n + 1)), [lockedSyncSettings]);
  // Read again whenever the app comes back to the front: the person may have just changed it in system settings.
  useEffect(() => {
    let live = true;
    const refresh = () =>
      void lockedSync.cardAllowed().then((allowed) => live && setCardAllowed(allowed));
    refresh();
    const sub = AppState.addEventListener('change', (state) => state === 'active' && refresh());
    return () => {
      live = false;
      sub.remove();
    };
  }, [lockedSync]);

  const { transcribeWhileLocked, onlyWhileCharging } = lockedSyncSettings.get();
  const ios = Platform.OS === 'ios';
  const cardName = ios ? 'Live Activities' : 'Notifications';
  const row = [styles.row, { borderColor: colors.edge }];
  const track = { false: colors.edge, true: colors.ok };
  const thumb = (on: boolean) => (on || scheme === 'light' ? '#ffffff' : colors.edgeStrong);

  return (
    <View style={styles.group} testID={settingsSectionTestIds.lockedSync}>
      <Text style={[styles.header, { color: colors.inkMuted }]}>WHILE THE PHONE IS LOCKED</Text>
      <View style={[styles.root, { backgroundColor: colors.panel, borderColor: colors.edge }]}>
        <View style={row}>
          <View style={styles.grow}>
            <Text style={[styles.title, { color: colors.ink }]}>Transcribe and upload</Text>
            <Text style={[styles.desc, { color: colors.inkMuted }]}>
              Starts at Stop, even with the screen off. Pauses below 20% battery or when the phone
              is hot.
            </Text>
          </View>
          <Switch
            accessibilityLabel="Transcribe and upload"
            value={transcribeWhileLocked}
            trackColor={track}
            thumbColor={thumb(transcribeWhileLocked)}
            onValueChange={(value) => void lockedSyncSettings.set({ transcribeWhileLocked: value })}
          />
        </View>
        <View style={row}>
          <View style={styles.grow}>
            <Text style={[styles.title, { color: colors.ink }]}>Only while charging</Text>
            <Text style={[styles.desc, { color: colors.inkMuted }]}>
              Otherwise it runs on battery too
            </Text>
          </View>
          <Switch
            accessibilityLabel="Only while charging"
            value={onlyWhileCharging}
            trackColor={track}
            thumbColor={thumb(onlyWhileCharging)}
            onValueChange={(value) => void lockedSyncSettings.set({ onlyWhileCharging: value })}
          />
        </View>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Lock-screen card"
          style={[row, styles.last]}
          onPress={() => lockedSync.openCardSettings()}
        >
          <View style={styles.grow}>
            <Text style={[styles.title, { color: colors.ink }]}>Lock-screen card</Text>
            <Text style={[styles.desc, { color: colors.inkMuted }]}>
              {cardAllowed === null
                ? 'Shows "Recording" and the time, never titles.'
                : cardAllowed
                  ? `${cardName} are on. Shows "Recording" and the time, never titles.`
                  : `${cardName} are off. Tap to open the setting.`}
            </Text>
          </View>
          {cardAllowed === null ? null : (
            <View
              style={[styles.pill, { backgroundColor: cardAllowed ? colors.okSoft : colors.edge }]}
            >
              {cardAllowed ? <Icon name="check" color={colors.ok} size={16} /> : null}
              <Text style={[styles.pillText, { color: cardAllowed ? colors.ok : colors.inkMuted }]}>
                {cardAllowed ? 'On' : 'Off'}
              </Text>
            </View>
          )}
        </Pressable>
      </View>
      {ios && !lockedSync.continuedSupported() ? (
        <Text style={[styles.desc, styles.note, { color: colors.inkMuted }]}>
          Transcribing while locked needs iOS 26 or later. Older iPhones sync when you open the app.
        </Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  group: { gap: 8 },
  header: { fontFamily: fonts.bold, fontSize: 14, letterSpacing: 1, paddingHorizontal: 4 },
  root: { borderWidth: 1, borderRadius: 20, overflow: 'hidden' },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 20,
    paddingVertical: 20,
    gap: 12,
    borderBottomWidth: 1,
  },
  last: { borderBottomWidth: 0 },
  grow: { flex: 1 },
  title: { fontFamily: fonts.bold, fontSize: 18 },
  desc: { fontFamily: fonts.regular, fontSize: 16 },
  note: { paddingHorizontal: 4 },
  pill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 999,
  },
  pillText: { fontFamily: fonts.bold, fontSize: 16 },
});
