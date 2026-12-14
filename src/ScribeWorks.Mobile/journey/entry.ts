// The Node entry of app-journey.mjs. nodeAsReactNative stays the first import: SignalR picks its transport when it loads.
import './nodeAsReactNative';
import { runJourney } from './main';
import { steps } from './steps';

declare const __APP_VERSION__: string;

const outcome = await runJourney({
  env: process.env,
  app: __APP_VERSION__,
  steps,
  fetch,
  log: (message) => console.error(message),
});
// The report is the last line of stdout. Exiting here means an open connection can't hold the process.
if (outcome.report) console.log(JSON.stringify(outcome.report));
process.exit(outcome.exitCode);
