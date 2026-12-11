import { makeRedirectUri } from 'expo-auth-session';
import { createEntraSignIn } from './expoEntraSignIn';

describe('expoEntraSignIn', () => {
  it('loads expo-auth-session as a value import', () => {
    expect(makeRedirectUri).toEqual(expect.any(Function));
    expect(createEntraSignIn(Date.now).signIn).toEqual(expect.any(Function));
  });
});
