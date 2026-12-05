import { renderRouter, screen } from 'expo-router/testing-library';
import { Text } from 'react-native';
import SignedIn from '../app/signed-in';

// The handoff's return link is also opened as a route; it must land on the home tab, not "Unmatched Route".
describe('signed-in route', () => {
  it('redirects the handoff return link home', async () => {
    await renderRouter(
      { index: () => <Text>home</Text>, 'signed-in': SignedIn },
      { initialUrl: '/signed-in?code=abc&state=def' },
    );

    expect(await screen.findByText('home')).toBeOnTheScreen();
    expect(screen).toHavePathname('/');
  });
});
