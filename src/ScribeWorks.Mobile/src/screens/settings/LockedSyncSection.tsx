import { useEffect, useState } from 'react';
import { AppState, Platform, StyleSheet, Text, View } from 'react-native';
import { useServices } from '../../services/ServicesProvider';
import {
  chromeText,
  Icon,
  radius,
  SectionHeader,
  SettingsRow,
  space,
  Toggle,
  type,
  useTheme,
  useToast,
} from '../../theme';
import { settingsSectionTestIds } from '../screenTestIds';

// Settings › While the phone is locked: whether recordings transcribe and upload with the screen off, whether that
// waits for a charger, and a read-only row for whether the system lets the lock-screen card show.
export function LockedSyncSection() {
  const { colors } = useTheme();
  const toast = useToast();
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
  const divider = [styles.divider, { borderColor: colors.edge }];
  const failed = () => toast.show("Couldn't save that. Try again.", { tone: 'error' });

  return (
    <View style={styles.group} testID={settingsSectionTestIds.lockedSync}>
      <SectionHeader label="While the phone is locked" />
      <View style={[styles.root, { backgroundColor: colors.panel, borderColor: colors.edge }]}>
        <SettingsRow
          title="Transcribe and upload"
          description="Starts at Stop, even with the screen off"
          right={
            <Toggle
              accessibilityLabel="Transcribe and upload"
              value={transcribeWhileLocked}
              onChange={(next) => lockedSyncSettings.set({ transcribeWhileLocked: next })}
              onError={failed}
            />
          }
        />
        <View style={divider}>
          <SettingsRow
            title="Only while charging"
            description="Otherwise it runs on battery too"
            right={
              <Toggle
                accessibilityLabel="Only while charging"
                value={onlyWhileCharging}
                onChange={(next) => lockedSyncSettings.set({ onlyWhileCharging: next })}
                onError={failed}
              />
            }
          />
        </View>
        <View style={divider}>
          <SettingsRow
            title="Lock-screen card"
            description={
              cardAllowed === null
                ? 'Shows "Recording" and the time, never titles.'
                : cardAllowed
                  ? `${cardName} are on. Shows "Recording" and the time, never titles.`
                  : `${cardName} are off. Tap to open the setting.`
            }
            onPress={() => lockedSync.openCardSettings()}
            right={
              cardAllowed === null ? null : (
                <View
                  style={[
                    styles.pill,
                    { backgroundColor: cardAllowed ? colors.okSoft : colors.edge },
                  ]}
                >
                  {cardAllowed ? <Icon name="check" color={colors.ok} size={14} /> : null}
                  <Text
                    {...chromeText}
                    style={[type.caption, { color: cardAllowed ? colors.ok : colors.inkMuted }]}
                  >
                    {cardAllowed ? 'On' : 'Off'}
                  </Text>
                </View>
              )
            }
          />
        </View>
      </View>
      {ios && !lockedSync.continuedSupported() ? (
        <Text style={[type.small, styles.note, { color: colors.inkMuted }]}>
          Transcribing while locked needs iOS 26 or later. Older iPhones sync when you open the app.
        </Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  group: { gap: 0 },
  root: { borderWidth: StyleSheet.hairlineWidth, borderRadius: radius.card, overflow: 'hidden' },
  divider: { borderTopWidth: StyleSheet.hairlineWidth },
  note: { paddingHorizontal: space.xs, paddingTop: space.s },
  pill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.xs,
    paddingHorizontal: space.m,
    paddingVertical: space.xs,
    borderRadius: radius.pill,
  },
});
