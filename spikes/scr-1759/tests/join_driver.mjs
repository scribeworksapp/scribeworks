// node tests/join_driver.mjs <cases.json>  ->  the app's join (through rules/app-join.ts) of [{windows, options}], as JSON.
import '../loader.mjs';
import { readFileSync, writeSync } from 'node:fs';

const { joinWindows } = await import('../rules/app-join.ts');
const cases = JSON.parse(readFileSync(process.argv[2], 'utf8'));
const text = Buffer.from(JSON.stringify(cases.map(({ windows, options }) => joinWindows(windows, options))));
for (let at = 0; at < text.length; ) at += writeSync(1, text, at);
