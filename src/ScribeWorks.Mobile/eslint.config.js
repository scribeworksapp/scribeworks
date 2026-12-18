const eslint = require('@eslint/js');
const tseslint = require('typescript-eslint');
const scribeworks = require('./eslint-rules');

// The test harness (src/test-support/) is for tests only: production code never imports it.
const testFiles = ['jest.setup.ts', '**/*.test.ts', '**/*.spec.tsx', 'src/test-support/**'];
const testSupportImports = ['**/test-support', '**/test-support/**'];

module.exports = tseslint.config(
  // fixtures/ holds code that breaks these rules on purpose (src/lint.test.ts lints it).
  { ignores: ['android', 'ios', 'dist', 'dist-journey', '.expo', 'expo-env.d.ts', 'fixtures'] },
  { linterOptions: { reportUnusedDisableDirectives: 'error' } },
  eslint.configs.recommended,
  tseslint.configs.recommended,
  {
    // The CommonJS config files Metro, Babel, Jest and ESLint load.
    files: ['*.js', 'plugins/*.js', 'eslint-rules/*.js'],
    languageOptions: {
      sourceType: 'commonjs',
      globals: { module: 'writable', require: 'readonly', __dirname: 'readonly' },
    },
    rules: { '@typescript-eslint/no-require-imports': 'off' },
  },
  {
    files: ['scripts/*.mjs'],
    languageOptions: { globals: { URL: 'readonly' } },
  },
  {
    // The journey's build and dev-run scripts run in Node.
    files: ['journey/*.mjs'],
    languageOptions: {
      globals: { process: 'readonly', console: 'readonly', fetch: 'readonly', URL: 'readonly' },
    },
  },
  {
    // The UI kit takes every colour from useTheme(): no hex or rgba() literals.
    files: ['src/ui/**'],
    rules: {
      'no-restricted-syntax': [
        'error',
        {
          selector: 'Literal[value=/^#[0-9a-fA-F]{3,8}$/]',
          message: 'Use a useTheme() colour, not a hex literal.',
        },
        {
          selector: 'Literal[value=/^rgba?\\(/]',
          message: 'Use a useTheme() colour, not rgb()/rgba().',
        },
        {
          selector: 'TemplateElement[value.raw=/#[0-9a-fA-F]{3,8}|rgba?\\(/]',
          message: 'Use a useTheme() colour, not a hex or rgb() literal.',
        },
      ],
    },
  },
  {
    // A floating promise hides a rejection and races the next line: expo-file-system 58 made
    // File.copy/move/write async (SCR-353). Type-aware, so only the app's own source is linted.
    files: ['src/**/*.{ts,tsx}', 'app/**/*.{ts,tsx}'],
    languageOptions: { parserOptions: { projectService: true, tsconfigRootDir: __dirname } },
    rules: { '@typescript-eslint/no-floating-promises': 'error' },
  },
  {
    // The theme kit is where the raw primitives are wrapped; tests and fixtures may use them freely.
    files: ['src/**/*.{ts,tsx}', 'app/**/*.{ts,tsx}'],
    ignores: ['src/theme/**', ...testFiles],
    plugins: { scribeworks },
    rules: {
      'scribeworks/no-raw-pressable': 'error',
      'scribeworks/no-raw-modal': 'error',
      'scribeworks/no-raw-font-size': 'error',
      'scribeworks/no-raw-haptics': 'error',
    },
  },
  {
    ignores: testFiles,
    rules: {
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            {
              group: testSupportImports,
              message: 'Only test files (*.test.ts, *.spec.tsx) import src/test-support/.',
            },
          ],
        },
      ],
    },
  },
);
