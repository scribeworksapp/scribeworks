import { useRouter } from 'expo-router';
import { useSyncExternalStore } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { useServices } from '../../services/ServicesProvider';
import { groupHref } from '../../settings/registry';
import { chromeText, fonts, Icon, radius, space, Tappable, type, useTheme } from '../../theme';
import { serverHost } from './sections/AccountSection';

const AVATAR = 52;

// Up to two initials of the name, or of the email's local part when there is no name.
export function initialsOf(name: string | null, email: string | null): string {
  const source = (name?.trim() || email?.split('@')[0] || '').trim();
  const words = source.split(/[\s._-]+/).filter(Boolean);
  const letters = words.length > 1 ? words[0][0] + words[words.length - 1][0] : source.slice(0, 2);
  return letters.toUpperCase() || '?';
}

// The signed-in person and their server, opening the account group (G1).
export function AccountCard() {
  const { colors } = useTheme();
  const { session } = useServices();
  const current = useSyncExternalStore(session.subscribe, session.get);
  const router = useRouter();
  if (!current) return null;
  const { me, serverUrl } = current;
  const name = me.name ?? me.email ?? 'Signed in';
  // A state this build doesn't know has no role word.
  const state =
    me.state === 'unknown' || me.state === 'rejected'
      ? null
      : me.state === 'pending'
        ? 'Waiting for approval'
        : me.isAdmin
          ? 'Admin'
          : 'Member';
  const line = state ? `${serverHost(serverUrl)} · ${state}` : serverHost(serverUrl);
  return (
    <Tappable
      shape="row"
      testID="settings-account-card"
      accessibilityRole="button"
      accessibilityLabel={`${name}, ${line}`}
      onPress={() => router.push(groupHref('account') as never)}
      style={[styles.card, { backgroundColor: colors.panel, borderColor: colors.edge }]}
      pressedStyle={{ backgroundColor: colors.edge }}
    >
      <View style={[styles.avatar, { backgroundColor: colors.signalSoft }]}>
        <Text {...chromeText} style={[type.title, { color: colors.signalText }]}>
          {initialsOf(me.name, me.email)}
        </Text>
      </View>
      <View style={styles.text}>
        <Text numberOfLines={1} style={[type.body, { color: colors.ink, fontFamily: fonts.bold }]}>
          {name}
        </Text>
        <Text
          numberOfLines={1}
          style={[type.small, { color: me.state === 'pending' ? colors.wait : colors.inkMuted }]}
        >
          {line}
        </Text>
      </View>
      <Icon name="forward" color={colors.inkMuted} size={20} />
    </Tappable>
  );
}

const styles = StyleSheet.create({
  card: {
    marginTop: space.l,
    borderWidth: 1,
    borderRadius: radius.card,
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.l,
    padding: space.l,
  },
  avatar: {
    width: AVATAR,
    height: AVATAR,
    borderRadius: AVATAR / 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  text: { flex: 1, justifyContent: 'center' },
});
