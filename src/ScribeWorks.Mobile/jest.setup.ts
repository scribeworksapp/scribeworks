// Jest setup for screen specs: every native module the app uses gets a fake here, so specs run without a device. A
// native module added later gets its fake here too.
jest.mock(
  'react-native-safe-area-context',
  () => jest.requireActual('react-native-safe-area-context/jest/mock').default,
);
jest.mock('expo-constants', () => ({
  __esModule: true,
  default: {
    expoConfig: {
      name: 'ScribeWorks',
      slug: 'scribeworks',
      scheme: 'scribeworks',
      version: '0.0.0',
    },
  },
}));
