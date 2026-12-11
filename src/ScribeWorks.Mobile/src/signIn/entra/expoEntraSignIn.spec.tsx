import { createEntraSignIn } from './expoEntraSignIn';

describe('expoEntraSignIn', () => {
  it('loads expo-auth-session through the stub module', () => {
    expect(createEntraSignIn().signIn).toEqual(expect.any(Function));
  });
});
