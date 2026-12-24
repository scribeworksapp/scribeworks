// timeout 120 node --test tests/similar-voices.test.mjs   (run from spikes/scr-1759)
import '../loader.mjs';
import assert from 'node:assert/strict';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { beforeEach, test } from 'node:test';

const rule = await import('../rules/similar-voices.ts');
const app = await import('../../../src/ScribeWorks.Mobile/src/core/speakers/speakerJoin.ts');

const OPTIONS = { threshold: 0.5, numClusters: null, minShare: 0.02, minSeconds: 10 };
const OFF = { apartThreshold: 0.5 };
beforeEach(() => rule.configure({}));

const plain = (joined) => ({ turns: joined.turns, count: joined.count, speakerOf: [...joined.speakerOf].sort() });

// Unit vectors whose pairwise likeness is exactly `cos` (all pairs the same).
function voices(count, cos) {
  return Array.from({ length: count }, (_, k) => {
    const v = new Array(count + 1).fill(0);
    v[0] = Math.sqrt(cos);
    v[k + 1] = Math.sqrt(1 - cos);
    return v;
  });
}

// One window per list of [centroid, seconds]; each voice gets one turn as long as its speech.
function windows(...perWindow) {
  let at = 0;
  return perWindow.map((list, index) => {
    const startMs = at;
    const turns = [];
    const speakers = list.map(([centroid, seconds], local) => {
      turns.push({ startMs: at, endMs: at + seconds * 1000, local });
      at += seconds * 1000;
      return { local, centroid, speechMs: seconds * 1000 };
    });
    return { index, startMs, endMs: at, turns, speakers };
  });
}

const people = (w, options = OPTIONS) => rule.joinWindows(w, options).count;
const appPeople = (w, options = OPTIONS) => app.joinWindows(w, options).count;

test('two long voices of one window stay apart at a likeness of 0.65', () => {
  const [a, b] = voices(2, 0.65);
  const w = windows([[a, 60], [b, 60]]);
  assert.equal(appPeople(w), 1);
  assert.equal(people(w), 2);
});

test('two long voices of one window join at a likeness of 0.75', () => {
  const [a, b] = voices(2, 0.75);
  assert.equal(people(windows([[a, 60], [b, 60]])), 1);
});

test('two long voices of one window join at a likeness of exactly 0.7', () => {
  // 7 of 10: the cosine comes out as the very number 0.7.
  const w = windows([[[1, 0, 0, 0], 60], [[7, 7, 1, 1], 60]]);
  assert.equal(people(w), 1);
  rule.configure({ apartThreshold: 0.7000001 });
  assert.equal(people(w), 2, 'the pair sits right on the limit');
});

test('45 s is long and 44 s is not', () => {
  const [a, b] = voices(2, 0.65);
  assert.equal(people(windows([[a, 45], [b, 45]])), 2);
  assert.equal(people(windows([[a, 44], [b, 60]])), 1);
  assert.equal(people(windows([[a, 60], [b, 44]])), 1);
});

test('voices of two different windows join as today', () => {
  const [a, b] = voices(2, 0.65);
  assert.equal(people(windows([[a, 60]], [[b, 60]])), 1);
});

test('a chain does not bring two voices of one window together', () => {
  // a and c are in window 0 and only 0.55 alike. b (window 1) is 0.9 like a and 0.75 like c.
  const unit = (x, y, z) => [x, y, z];
  const a = unit(1, 0, 0);
  const c = unit(0.55, Math.sqrt(1 - 0.55 ** 2), 0);
  const by = (0.75 - 0.9 * c[0]) / c[1];
  const b = unit(0.9, by, Math.sqrt(1 - 0.81 - by ** 2));
  // b is listed first, so the joined pair's first member is not the one that shares c's window.
  const w = windows([[b, 60]], [[a, 60], [c, 60]]);
  assert.equal(appPeople(w), 1);
  const joined = rule.joinWindows(w, OPTIONS);
  assert.equal(joined.count, 2);
  assert.equal(joined.speakerOf.get('0:0'), joined.speakerOf.get('1:0'), 'a and b join');
  assert.notEqual(joined.speakerOf.get('1:0'), joined.speakerOf.get('1:1'), 'c stays apart from a');
});

test('a refused best pair does not stop a later allowed one', () => {
  // a and b (one window) are the closest pair, at 0.65: refused. d and e (two windows) are 0.6 alike: they still join.
  const [a, b] = voices(2, 0.65);
  const pad = (v, n) => [...v, ...new Array(n).fill(0)];
  const d = [0, 0, 0, 1, 0];
  const e = [0, 0, 0, 0.6, 0.8];
  const w = windows([[pad(a, 2), 60], [pad(b, 2), 60], [d, 60]], [[e, 60]]);
  const joined = rule.joinWindows(w, OPTIONS);
  assert.equal(joined.speakerOf.get('0:2'), joined.speakerOf.get('1:0'));
  assert.equal(joined.count, 3);
});

test('a People count of 2 wins over three voices the rule kept apart', () => {
  const w = windows(voices(3, 0.65).map((v) => [v, 60]));
  assert.equal(people(w), 3);
  assert.equal(people(w, { ...OPTIONS, numClusters: 2 }), 2);
  assert.equal(people(w, { ...OPTIONS, numClusters: 1 }), 1);
});

test('with a People count of 3, three voices the app merged first can be found', () => {
  const w = windows(voices(3, 0.65).map((v) => [v, 60]));
  assert.equal(appPeople(w, { ...OPTIONS, numClusters: 3 }), 1);
  assert.equal(people(w, { ...OPTIONS, numClusters: 3 }), 3);
});

test('a short voice the rule kept apart still folds when it is tiny', () => {
  const [a, b] = voices(2, 0.65);
  rule.configure({ apartSeconds: 5 });
  assert.equal(people(windows([[a, 600], [b, 9]])), 1);
  assert.equal(people(windows([[a, 600], [b, 20]])), 2);
});

test('no speaker long enough for a voice print still gives one speaker, as the app does', () => {
  const w = windows([[null, 1], [null, 1]]);
  assert.deepEqual(plain(rule.joinWindows(w, OPTIONS)), plain(app.joinWindows(w, OPTIONS)));
  assert.equal(people(w), 1);
});

test('an unknown option or a value that is not a number is refused', () => {
  assert.throws(() => rule.configure({ apartSecond: 45 }), /no option called apartSecond/);
  assert.throws(() => rule.configure({ apartSeconds: '45' }), /is a number/);
});

test('with the rule off the module equals the app on every golden case', () => {
  const golden = new URL('../../../src/contracts/speakers/join-golden.json', import.meta.url);
  const { cases } = JSON.parse(readFileSync(golden, 'utf8'));
  assert.ok(cases.length >= 10, `only ${cases.length} golden cases`);
  rule.configure(OFF);
  for (const c of cases) {
    assert.deepEqual(plain(rule.joinWindows(c.windows, c.options)), plain(app.joinWindows(c.windows, c.options)), c.name);
  }
});

// Saved speaker windows of this host: the older run's and this plan's own. The reserve's are kept in another folder.
function savedWindowFiles() {
  const run = process.env.SCR1759_RUN ?? join(homedir(), '_REPOS/scr-1759-run');
  const folders = [join(homedir(), '_REPOS/scr-1355-run/cache/speakers')];
  const cache = join(run, 'cache');
  if (existsSync(cache)) {
    for (const name of readdirSync(cache).filter((n) => n.startsWith('models-'))) folders.push(join(cache, name, 'speakers'));
  }
  return folders
    .filter((folder) => existsSync(folder))
    .flatMap((folder) => readdirSync(folder).filter((n) => n.endsWith('.json')).map((n) => join(folder, n)));
}

test('with the rule off the module equals the app on every saved window file', (t) => {
  const files = savedWindowFiles();
  if (files.length === 0) return t.skip('no saved speaker windows on this machine');
  let compared = 0;
  let changedByRule = 0;
  for (const file of files) {
    const saved = JSON.parse(readFileSync(file, 'utf8'));
    if (!saved.complete) continue;
    compared += 1;
    for (const numClusters of [null, 2, 3]) {
      const options = { ...OPTIONS, numClusters };
      const theirs = plain(app.joinWindows(saved.windows, options));
      rule.configure(OFF);
      assert.deepEqual(plain(rule.joinWindows(saved.windows, options)), theirs, `${file} people ${numClusters}`);
      rule.configure({});
      if (numClusters === null && rule.joinWindows(saved.windows, options).count !== theirs.count) changedByRule += 1;
    }
  }
  t.diagnostic(`${compared} window files compared; the rule on changes the count in ${changedByRule}`);
  assert.ok(compared >= 29, `only ${compared} files`);
  assert.ok(changedByRule > 0, 'the comparison must be able to see the rule');
});
