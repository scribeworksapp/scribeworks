import { useRouter } from 'expo-router';
import { useSyncExternalStore } from 'react';
import { useServices } from '../../services/ServicesProvider';
import { groupHref } from '../../settings/registry';
import { ListRow } from '../../theme';
import { serverHost } from './sections/AccountSection';

// TODO: draw the account card as the mock-up has it (avatar, name, email, server and state).
// The signed-in person and their server, opening the account group. Placeholder: one row.
export function AccountCard() {
  const { session } = useServices();
  const current = useSyncExternalStore(session.subscribe, session.get);
  const router = useRouter();
  if (!current) return null;
  return (
    <ListRow
      testID="settings-account-card"
      title={current.me.name ?? current.me.email ?? 'Signed in'}
      detail={serverHost(current.serverUrl)}
      icon="phone"
      chevron
      onPress={() => router.push(groupHref('account') as never)}
    />
  );
}
