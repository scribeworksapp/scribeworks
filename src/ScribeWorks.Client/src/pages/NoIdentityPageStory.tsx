import type { ProxyRefusal } from '../api/authOptionsTypes';
import { NoIdentityPage } from './NoIdentityPage';

// Mounts the no-identity page for its component test.
export function NoIdentityPageStory({ refused = null }: { refused?: ProxyRefusal | null }) {
  return <NoIdentityPage proxyName="Acme sign-in" refused={refused} />;
}
