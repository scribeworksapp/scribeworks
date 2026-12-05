import eslint from '@eslint/js';
import reactHooks from 'eslint-plugin-react-hooks';
import tseslint from 'typescript-eslint';

export default tseslint.config(
  {
    ignores: [
      '../ScribeWorks.WebApi/wwwroot',
      'playwright/.cache',
      'playwright-report',
      'test-results',
    ],
  },
  eslint.configs.recommended,
  tseslint.configs.recommended,
  // eslint-plugin-react-hooks@7's top-level `recommended-latest` still
  // exports `plugins` as a legacy string array, which ESLint 10's flat
  // config rejects; the properly-shaped flat variant lives under `.flat`.
  reactHooks.configs.flat['recommended-latest'],
  {
    // The Docker frontend stage copies only this package, so a static import of the golden
    // contracts (src/contracts) breaks the image's tsc build. Specs read them at run time with
    // readFileSync(new URL(...)), and stubContract uses import.meta.glob.
    rules: {
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            {
              group: ['**/contracts/**'],
              message:
                'Read golden contracts at run time (readFileSync(new URL(...))) or via stubContract: the Docker build has no src/contracts.',
            },
          ],
        },
      ],
    },
  },
);
