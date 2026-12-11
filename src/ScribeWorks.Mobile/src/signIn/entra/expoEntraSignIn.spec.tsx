import { makeRedirectUri } from 'expo-auth-session';
import { createEntraSignIn, expoAuthSessionLoaded } from './expoEntraSignIn';

describe('expoEntraSignIn', () => {
  it('loads expo-auth-session as a value import', () => {
    expect(makeRedirectUri).toEqual(expect.any(Function));
    expect(expoAuthSessionLoaded).toBe(makeRedirectUri);
    expect(createEntraSignIn(Date.now).signIn).toEqual(expect.any(Function));
  });
});
