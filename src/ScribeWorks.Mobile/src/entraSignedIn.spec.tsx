import { renderRouter, screen } from 'expo-router/testing-library';
import { Text } from 'react-native';
import EntraSignedIn from '../app/entra-signed-in';

// The Entra return link is also opened as a route; it must land on the home tab, not "Unmatched Route".
describe('entra-signed-in route', () => {
  it('redirects the Entra return link home', async () => {
    await renderRouter(
      { index: () => <Text>home</Text>, 'entra-signed-in': EntraSignedIn },
      { initialUrl: '/entra-signed-in?code=abc&state=def' },
    );

    expect(await screen.findByText('home')).toBeOnTheScreen();
    expect(screen).toHavePathname('/');
  });
});
