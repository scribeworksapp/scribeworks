// Lets node's type stripping load the app's TypeScript, whose imports have no extension. Used only by tools/phrase-goldens.ts.
import { registerHooks } from 'node:module';
import { existsSync } from 'node:fs';
import { fileURLToPath, URL } from 'node:url';

registerHooks({
  resolve(specifier, context, next) {
    if (specifier.startsWith('.') && context.parentURL && !/\.[cm]?[jt]s$/.test(specifier)) {
      const candidate = new URL(`${specifier}.ts`, context.parentURL);
      if (existsSync(fileURLToPath(candidate))) return next(candidate.href, context);
    }
    return next(specifier, context);
  },
});
