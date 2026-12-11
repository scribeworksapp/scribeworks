import type { TokenResponse } from 'expo-auth-session';
import type { EntraSignIn } from './EntraSignIn';
import { EntraSignInError } from './EntraSignIn';

// TokenResponse is the shape expo-auth-session returns after code exchange; imported so Jest loads the module now.
export type ExpoAuthSessionTokenResponse = TokenResponse;

// TODO: run expo-auth-session in the system browser with PKCE, exchange codes and refresh tokens.
export function createEntraSignIn(): EntraSignIn {
  return {
    signIn: async () => {
      throw new EntraSignInError('failed');
    },
    refresh: async () => {
      throw new EntraSignInError('failed');
    },
  };
}
