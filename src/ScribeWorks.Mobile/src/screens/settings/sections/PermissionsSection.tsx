import { useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { AppState, StyleSheet, Text, View } from 'react-native';
import type { PermissionId, PermissionState } from '../../../core/permissions/types';
import { SettingsAnchor } from '../../../settings/SettingsAnchor';
import { sectionTestId, type SearchEntry, type SectionModule } from '../../../settings/types';
import { useServices } from '../../../services/ServicesProvider';
import { Button, Icon, radius, SettingsRow, space, type, useTheme } from '../../../theme';

const rows: readonly {
  id: PermissionId;
  rowId: string;
  title: string;
  description: string;
  variant: 'primary' | 'secondary';
}[] = [
  {
    id: 'microphone',
    rowId: 'permissions.microphone',
    title: 'Microphone',
    description: "To record. Only while you're recording.",
    variant: 'primary',
  },
  {
    id: 'notifications',
    rowId: 'permissions.notifications',
    title: 'Notifications',
    description:
      'Shows a recording on the lock screen, and while transcribing when the phone is locked',
    variant: 'primary',
  },
  {
    id: 'background',
    rowId: 'permissions.background',
    title: 'Run in the background',
    description: 'So transcribing finishes while the phone is locked. Uses more battery.',
    variant: 'secondary',
  },
];

type States = Partial<Record<PermissionId, PermissionState>>;

// Reads every permission now, and again when the page comes back to the front or the app returns from the system's
// settings. Returns null until the first read settles.
function usePermissionStates() {
  const { permissions } = useServices();
  const [states, setStates] = useState<States | null>(null);
  const read = useCallback(async () => {
    const [microphone, notifications, background] = await Promise.all(
      rows.map((r) => permissions.state(r.id)),
    );
    return { microphone, notifications, background } satisfies States;
  }, [permissions]);

  useFocusEffect(
    useCallback(() => {
      let live = true;
      void read().then((next) => live && setStates(next));
      return () => {
        live = false;
      };
    }, [read]),
  );
  useEffect(() => {
    let live = true;
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active') void read().then((next) => live && setStates(next));
    });
    return () => {
      live = false;
      sub.remove();
    };
  }, [read]);

  const request = async (id: PermissionId) => {
    await permissions.request(id);
    setStates(await read());
  };
  return { states, request, openSettings: (id: PermissionId) => permissions.openSettings(id) };
}

function Status({ state, title }: { state: PermissionState; title: string }) {
  const { colors } = useTheme();
  return (
    <View
      style={styles.status}
      accessibilityLabel={`${title}: ${state === 'allowed' ? 'Allowed' : 'Not allowed'}`}
    >
      <Icon
        name={state === 'allowed' ? 'check' : 'close'}
        color={state === 'allowed' ? colors.ok : colors.danger}
        size={18}
      />
      <Text style={[type.small, { color: state === 'allowed' ? colors.inkMuted : colors.danger }]}>
        {state === 'allowed' ? 'Allowed' : 'Not allowed'}
      </Text>
    </View>
  );
}

// Settings › Recording › Permissions, and the wizard's Permissions step (K4): the microphone, notifications and, on
// Android, running in the background. One row per permission this phone has. The row shows the state and the one thing
// that helps: Allow while the system can still ask, Open settings once it won't.
export function PermissionsSection() {
  const { colors } = useTheme();
  const { states, request, openSettings } = usePermissionStates();
  if (!states) return null;
  const shown = rows.filter((r) => states[r.id] !== 'unsupported' && states[r.id] !== undefined);

  return (
    <View testID={sectionTestId('permissions')} style={styles.root}>
      <View style={[styles.card, { backgroundColor: colors.panel, borderColor: colors.edge }]}>
        {shown.map((row, i) => {
          const state = states[row.id] as PermissionState;
          return (
            <SettingsAnchor key={row.id} rowId={row.rowId}>
              <View style={i > 0 ? [styles.divider, { borderColor: colors.edge }] : undefined}>
                <SettingsRow
                  title={row.title}
                  description={row.description}
                  wrapDescription
                  right={
                    <View style={styles.slot}>
                      {/* The widest state (refused) laid out unseen: the slot, and so the description's width, stay put. */}
                      <View
                        style={styles.sizer}
                        accessibilityElementsHidden
                        importantForAccessibility="no-hide-descendants"
                      >
                        <View style={styles.refused}>
                          <Status state="denied" title={row.title} />
                          <Button
                            variant="secondary"
                            size="small"
                            label="Open settings"
                            onPress={() => undefined}
                          />
                        </View>
                      </View>
                      {state === 'allowed' ? (
                        <Status state={state} title={row.title} />
                      ) : state === 'ask' ? (
                        <Button
                          variant={row.variant}
                          size="small"
                          label="Allow"
                          onPress={() => void request(row.id)}
                          testID={`permission-allow-${row.id}`}
                        />
                      ) : (
                        <View style={styles.refused}>
                          <Status state={state} title={row.title} />
                          <Button
                            variant="secondary"
                            size="small"
                            label="Open settings"
                            onPress={() => void openSettings(row.id)}
                            testID={`permission-open-settings-${row.id}`}
                          />
                        </View>
                      )}
                    </View>
                  }
                />
              </View>
            </SettingsAnchor>
          );
        })}
      </View>
    </View>
  );
}

const search: readonly SearchEntry[] = rows.map((r) => ({
  rowId: r.rowId,
  title: r.title,
  description: r.description,
  keywords:
    r.id === 'microphone'
      ? ['permission', 'record', 'allow']
      : r.id === 'notifications'
        ? ['permission', 'lock screen', 'allow']
        : ['permission', 'battery', 'android', 'allow'],
}));

export const section: SectionModule = { Component: PermissionsSection, search };

const styles = StyleSheet.create({
  root: { gap: 0 },
  card: { borderWidth: StyleSheet.hairlineWidth, borderRadius: radius.card, overflow: 'hidden' },
  divider: { borderTopWidth: StyleSheet.hairlineWidth },
  status: { flexDirection: 'row', alignItems: 'center', gap: space.xs },
  refused: { alignItems: 'flex-end', gap: space.xs },
  slot: { alignItems: 'flex-end' },
  sizer: { height: 0, opacity: 0, overflow: 'hidden' },
});
