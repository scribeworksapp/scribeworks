// Lets Node load the app's TypeScript: the app writes its imports without an extension and Node refuses that.
// The same few lines as ts_driver.mjs in spikes/scr-1355. Import this file first, then import modules dynamically:
//   import './loader.mjs'; const app = await import('./rules/app-join.ts');
// or start Node with `--import ./loader.mjs`.
import { registerHooks } from 'node:module';

registerHooks({
  resolve: (specifier, context, next) =>
    next(specifier.startsWith('.') && !/\.\w+$/.test(specifier) ? `${specifier}.ts` : specifier, context),
});
