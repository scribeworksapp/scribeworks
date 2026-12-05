import { renderRouter, screen } from 'expo-router/testing-library';
import { homeTestIds } from './screens/home/testIds';

// The real app/ routes: opening the app lands on Home.
describe('app', () => {
  it('opens on Home', async () => {
    await renderRouter('./app', { initialUrl: '/' });

    expect(screen.getByTestId(homeTestIds.title)).toHaveTextContent('ScribeWorks');
    expect(screen.getByTestId(homeTestIds.version)).toHaveTextContent('Version 0.0.0');
  });
});
