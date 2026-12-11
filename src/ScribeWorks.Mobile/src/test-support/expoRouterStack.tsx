import { Text } from 'react-native';

// The nav bar's stand-in for expo-router's Stack, for a spec's jest.mock('expo-router') factory. It draws what a screen's
// Stack.Screen options set: the title and the headerRight (so the More button can be pressed).
// In a factory: `Stack: jest.requireActual('../../test-support/expoRouterStack').Stack`.
export const Stack = {
  Screen: ({ options }: { options: { title?: string; headerRight?: () => unknown } }) => (
    <>
      <Text testID="nav-title">{options.title}</Text>
      {options.headerRight?.() as never}
    </>
  ),
};
