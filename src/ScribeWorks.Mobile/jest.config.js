// Screens: jest-expo with React Native Testing Library, *.spec.tsx only (pure modules are *.test.ts under Vitest).
module.exports = {
  preset: 'jest-expo',
  // Every use of a global goes through Jest's sandbox, which makes audio loops full of Math calls about 5 times slower.
  sandboxInjectedGlobals: ['Math'],
  testMatch: ['<rootDir>/src/**/*.spec.tsx'],
  setupFilesAfterEnv: ['<rootDir>/jest.setup.ts'],
  // expo-router/testing-library re-mocks reanimated with react-native-reanimated/mock; send that to our fake.
  moduleNameMapper: {
    '^react-native-reanimated/mock$': '<rootDir>/src/test-support/reanimatedFake.ts',
  },
  transformIgnorePatterns: [
    '/node_modules/(?!(.pnpm|react-native|@react-native|@react-native-community|expo|@expo|@expo-google-fonts|react-navigation|@react-navigation|native-base|standard-navigation|@noble))',
    '/node_modules/react-native-reanimated/plugin/',
    '/node_modules/@react-native/babel-preset/',
  ],
  // Busy CI runners blow Jest's 5 s default.
  testTimeout: 15000,
  // React's act() queues its final flush with setImmediate. Faked (expo-router's renderRouter turns fake timers on), a
  // test that renders the app after another such test can wait on a tick that never comes. Leave it real.
  fakeTimers: { doNotFake: ['setImmediate'] },
};
