import type { ReactNode } from 'react';

export function SessionGate({ children }: { children: ReactNode }) {
  // TODO: send signed-out people to sign-in
  return <>{children}</>;
}
