// The Node side of the runner (K4): loads an arm's modules and runs the app's own TypeScript on what Python sends.
// One JSON object per line on stdin and stdout. Python sends one command at a time and waits for its answer:
//   {cmd: 'load', id, join, piece, lines}   modules as {path, options} (join and lines may be null: the app's own)
//   {cmd: 'cap', id, modelId}               the app's phraseCapMs
//   {cmd: 'cut', id, file, capMs}           the app's own phrase segmenter on a float32 file: [[startMs, endMs, samples]]
//   {cmd: 'join', id, windows, numClusters} the join module, with the app's own threshold, apart and fold numbers
//   {cmd: 'piece', id, raw, modelId, codes} one piece through the stack of piece modules
//   {cmd: 'lines', id, pushes}              every raw line pushed in order, then flushed
// While a piece runs, Node asks Python for decodes: {type: 'decode', id, samples} and waits for {type: 'decoded', id, ...}.
// An answer is {type: <cmd>, id, ...}; a failure is {type: 'error', id, error}. Samples travel as base64 float32.
import './loader.mjs';
import { readFileSync } from 'node:fs';
import { createInterface } from 'node:readline';
import { pathToFileURL } from 'node:url';

const SRC = new URL('../../src/ScribeWorks.Mobile/src/', import.meta.url);
const app = (path) => import(new URL(path, SRC).href);
const { phraseGain } = await app('speech/phraseGain.ts');
const { phraseLevelDb } = await app('speech/phraseLevel.ts');
const { phraseCapMs } = await app('speech/phraseCap.ts');
const { createPhraseSegmenter } = await app('speech/phraseSegmenter.ts');
const { JOIN_THRESHOLD, APART_SECONDS, APART_THRESHOLD, FOLD_MIN_SHARE, FOLD_MIN_SECONDS } =
  await app('core/speakers/speakerTuning.ts');
const { languages } = await app('core/languages/languages.ts');
const { knows } = await app('core/transcribe/modelLanguages.ts');
const { modelCatalog } = await app('models/modelCatalog.ts');

const send = (value) => process.stdout.write(JSON.stringify(value) + '\n');
const toBase64 = (samples) => Buffer.from(samples.buffer, samples.byteOffset, samples.byteLength).toString('base64');
const fromBase64 = (text) => {
  const bytes = Buffer.from(text, 'base64');
  return new Float32Array(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength));
};

// What the app's decoder (speech/createSherpaDecoder.ts) says the language of a decode is. The same few rules, with the
// language table and the model catalog read from the app; the file itself can't be loaded here (it needs the phone's binding).
const tableCodes = new Set(languages.map((language) => language.code));
function languageCode(lang) {
  const code = (lang ?? '').replace(/^<\|/, '').replace(/\|>$/, '').trim();
  return tableCodes.has(code) ? code : '';
}
function languageOf(modelId, reported, text, codes) {
  if (modelId.startsWith('whisper-')) {
    const code = languageCode(reported);
    return code === 'zh' && codes.includes('yue') && !codes.includes('zh') ? 'yue' : code;
  }
  if (modelId === 'gigaspeech2-thai') return text === '' ? '' : 'th';
  const info = modelCatalog.find((entry) => entry.info.id === modelId)?.info;
  if (!info) throw new Error(`no model called ${modelId} in the app's catalog`);
  const known = codes.filter((code) => knows(info, code));
  return known.length === 1 ? known[0] : '';
}

const modules = { join: null, pieces: null, lines: null };
let decodeId = 0;
const waiting = new Map();

async function load(spec, role, exportName) {
  const mod = await import(pathToFileURL(spec.path).href);
  if (typeof mod[exportName] !== 'function') throw new Error(`${spec.path}: a ${role} module exports ${exportName}`);
  if (typeof mod.configure === 'function') mod.configure(spec.options ?? {});
  return mod;
}

async function handleLoad({ join, piece, lines }) {
  const root = (name) => ({ path: new URL(`./rules/app-${name}.ts`, import.meta.url).pathname, options: {} });
  modules.join = (await load(join ?? root('join'), 'join', 'joinWindows')).joinWindows;
  // The first module of the list is the outermost: it is called first. The app's own decode is always the innermost.
  let decoder = (await load(root('piece'), 'piece', 'createPiece')).createPiece();
  for (const spec of [...piece].reverse()) decoder = (await load(spec, 'piece', 'createPiece')).createPiece(decoder);
  modules.pieces = decoder;
  modules.lines = (await load(lines ?? root('lines'), 'lines', 'createAfterDecode')).createAfterDecode;
}

function checkDecoded(piece) {
  const bad = (what) => {
    throw new Error(`a piece module returned a piece with ${what}`);
  };
  if (piece === null || typeof piece !== 'object') bad('nothing in it');
  if (typeof piece.text !== 'string') bad('no text string');
  if (typeof piece.language !== 'string') bad('no language string');
  if (typeof piece.ms !== 'number') bad('no ms number');
  for (const key of ['tokens', 'times', 'durations']) if (!Array.isArray(piece[key])) bad(`no ${key} list`);
  if (typeof piece.decodedSamples !== 'number') bad('no decodedSamples number');
  return piece;
}

async function handlePiece({ raw, modelId, codes }) {
  const samples = fromBase64(raw);
  const gained = phraseGain(samples);
  const decode = (given) =>
    new Promise((resolve, reject) => {
      const id = ++decodeId;
      waiting.set(id, { resolve, reject, given });
      send({ type: 'decode', id, samples: toBase64(given) });
    }).then((answer) => ({
      text: answer.text,
      language: languageOf(modelId, answer.lang, answer.text, codes),
      ms: answer.seconds * 1000,
      tokens: answer.tokens,
      times: answer.times,
      durations: answer.durations,
      decodedSamples: answer.decodedSamples,
    }));
  const piece = checkDecoded(await modules.pieces({ raw: samples, gained, modelId, decode }));
  return { piece, levelDb: phraseLevelDb(samples) };
}

function handleLines({ pushes }) {
  const segments = [];
  const after = modules.lines((segment) => segments.push(segment));
  for (const push of pushes) after.push(push);
  after.flush();
  return { segments };
}

function handleJoin({ windows, numClusters }) {
  const joined = modules.join(windows, {
    threshold: JOIN_THRESHOLD,
    apartSeconds: APART_SECONDS,
    apartThreshold: APART_THRESHOLD,
    numClusters,
    minShare: FOLD_MIN_SHARE,
    minSeconds: FOLD_MIN_SECONDS,
  });
  return { turns: joined.turns, count: joined.count, speakerOf: Object.fromEntries(joined.speakerOf) };
}

function handleCut({ file, capMs }) {
  const bytes = readFileSync(file);
  const samples = new Float32Array(bytes.buffer, bytes.byteOffset, bytes.byteLength / 4);
  const phrases = [];
  const segmenter = createPhraseSegmenter(0, (p) => phrases.push([p.startedAtMs, p.endedAtMs, p.samples.length]), capMs);
  for (let at = 0; at < samples.length; at += 16000) segmenter.push(samples.subarray(at, at + 16000));
  segmenter.flush();
  return { phrases };
}

async function handle(message) {
  try {
    let answer = {};
    if (message.cmd === 'load') await handleLoad(message);
    else if (message.cmd === 'cap') answer = { capMs: phraseCapMs(message.modelId) };
    else if (message.cmd === 'cut') answer = handleCut(message);
    else if (message.cmd === 'join') answer = handleJoin(message);
    else if (message.cmd === 'piece') answer = await handlePiece(message);
    else if (message.cmd === 'lines') answer = handleLines(message);
    else throw new Error(`no command called ${message.cmd}`);
    send({ type: message.cmd, id: message.id, ...answer });
  } catch (error) {
    send({ type: 'error', id: message.id, error: error instanceof Error ? error.message : String(error) });
  }
}

// Commands run one at a time; answers to decode requests are handled at once, because a command is waiting for them.
let chain = Promise.resolve();
createInterface({ input: process.stdin, crlfDelay: Infinity }).on('line', (line) => {
  if (!line.trim()) return;
  const message = JSON.parse(line);
  if (message.type === 'decoded') {
    const asked = waiting.get(message.id);
    waiting.delete(message.id);
    if (message.error) asked.reject(new Error(message.error));
    else asked.resolve(message);
  } else {
    chain = chain.then(() => handle(message));
  }
});
