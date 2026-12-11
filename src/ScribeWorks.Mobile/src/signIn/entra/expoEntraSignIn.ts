import { makeRedirectUri } from 'expo-auth-session';
import type { EntraSignIn } from './EntraSignIn';
import { EntraSignInError } from './EntraSignIn';

// Referenced so Jest loads expo-auth-session when the stub module is imported.
export const expoAuthSessionLoaded = makeRedirectUri;

// TODO: run expo-auth-session in the system browser with PKCE, exchange codes and refresh tokens.
export function createEntraSignIn(now: () => number): EntraSignIn {
  void now;
  void expoAuthSessionLoaded;
  return {
    signIn: async () => {
      throw new EntraSignInError('failed');
    },
    refresh: async () => {
      throw new EntraSignInError('failed');
    },
  };
}
