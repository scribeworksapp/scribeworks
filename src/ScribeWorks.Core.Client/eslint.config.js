import eslint from '@eslint/js';
import tseslint from 'typescript-eslint';

// The core runs in the SPA (a browser) and in the phone (React Native), so it touches neither host: no browser globals
// and no React (the SPA and the phone pin different React versions, and two copies of React break hooks).
const bannedGlobals = ['window', 'document', 'localStorage', 'sessionStorage', 'navigator'];

export default tseslint.config(eslint.configs.recommended, tseslint.configs.recommended, {
  rules: {
    'no-restricted-globals': [
      'error',
      ...bannedGlobals.map((name) => ({
        name,
        message: `${name} is banned in @scribeworks/core: it runs in the browser and in React Native.`,
      })),
    ],
    'no-restricted-imports': [
      'error',
      {
        patterns: [
          {
            group: [
              'react',
              'react/*',
              'react-dom',
              'react-dom/*',
              'react-native',
              'react-native/*',
            ],
            message: '@scribeworks/core is framework-free: hooks live in each app.',
          },
        ],
      },
    ],
  },
});
