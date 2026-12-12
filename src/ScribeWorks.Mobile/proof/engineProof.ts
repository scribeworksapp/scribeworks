// Throwaway: SCR-1263 engine proof. Never merged. Reads /data/user/0/<pkg>/files/proof/cmd.json, runs one step against
// the models and clips pushed beside it, and prints every result as a PROOF_* line (Metro prints JS console output).
import { File } from 'expo-file-system';
import { createSTT } from 'react-native-sherpa-onnx/stt';

const ROOT = '/data/user/0/app.scribeworks.mobile/files/proof';
const log = (tag: string, value: unknown) =>
  console.log(`PROOF_${tag} ${typeof value === 'string' ? value : JSON.stringify(value)}`);
const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));
const now = () => Date.now();

async function rss(): Promise<Record<string, number>> {
  try {
    const text = await new File('file:///proc/self/status').text();
    const pick = (key: string) => Number(new RegExp(`${key}:\\s+(\\d+)`).exec(text)?.[1] ?? NaN);
    return { vmRssKb: pick('VmRSS'), vmHwmKb: pick('VmHWM') };
  } catch (error) {
    return { error: -1, message: String(error) as unknown as number };
  }
}

// The host reads this line from Metro and runs dumpsys meminfo before the step goes on.
async function memPoint(label: string) {
  log('MEM', { label, at: now(), ...(await rss()) });
  await sleep(6000);
}

type Stt = Awaited<ReturnType<typeof createSTT>>;
const wav = (name: string) => `${ROOT}/audio/${name}`;

async function decode(stt: Stt, name: string) {
  const started = now();
  const r = await stt.transcribeFile(wav(name));
  return {
    clip: name,
    ms: now() - started,
    text: r.text,
    lang: r.lang,
    tokens: r.tokens.length,
    chars: [...r.text.replace(/\s/g, '')].length,
  };
}

const whisperConfig = (language: string) => ({
  modelPath: { type: 'file' as const, path: `${ROOT}/whisper-small` },
  modelType: 'whisper' as const,
  numThreads: 4,
  modelOptions: { whisper: { language, task: 'transcribe' as const } },
});

async function q1() {
  const created = now();
  const stt = await createSTT(whisperConfig(''));
  log('Q1_CREATE', { ms: now() - created });
  await memPoint('whisper-loaded');
  for (const clip of ['th1.wav', 'sv-en.wav']) {
    for (const language of ['', 'en', 'th', '', 'th', 'en', '']) {
      const t0 = now();
      await stt.setConfig({ whisperLanguage: language });
      const setMs = now() - t0;
      log('Q1', { setTo: language === '' ? '(detect)' : language, setConfigMs: setMs, ...(await decode(stt, clip)) });
    }
  }
  await memPoint('whisper-after-q1');
  await stt.destroy();
}

async function q3() {
  // An engine created with '' decodes Thai: what does the engine report?
  const stt = await createSTT(whisperConfig(''));
  for (const clip of ['th0.wav', 'th1.wav', 'th2.wav', 'sv-en.wav', 'mix-en-th.wav']) {
    log('Q3', await decode(stt, clip));
  }
  await stt.destroy();
}

async function q2() {
  const stt = await createSTT(whisperConfig(''));
  const cycle = ['th', 'en', '', 'ja', 'de', 'zh'];
  await memPoint('q2-start');
  const times: number[] = [];
  let checks = 0;
  for (let i = 1; i <= 300; i += 1) {
    const language = cycle[i % cycle.length]!;
    const t0 = now();
    await stt.setConfig({ whisperLanguage: language });
    times.push(now() - t0);
    if (i % 50 === 0) {
      const r = await decode(stt, 'th-short.wav');
      checks += 1;
      log('Q2_DECODE', { switchNo: i, setTo: language || '(detect)', ...r, ...(await rss()) });
      await memPoint(`q2-after-${i}`);
    }
  }
  times.sort((a, b) => a - b);
  log('Q2', {
    switches: 300,
    decodes: checks,
    setConfigMs: { min: times[0], median: times[150], p95: times[285], max: times[299] },
  });
  await memPoint('q2-end');
  await stt.destroy();
}

const thaiConfig = (extra: Record<string, unknown> = {}) => ({
  modelPath: { type: 'file' as const, path: `${ROOT}/thai` },
  modelType: 'transducer' as const,
  numThreads: 4,
  ...extra,
});

async function q4() {
  const created = now();
  const greedy = await createSTT(thaiConfig());
  log('Q4_CREATE', { variant: 'greedy', ms: now() - created });
  await memPoint('thai-loaded');
  for (const clip of ['th0.wav', 'th1.wav', 'th2.wav', 'th9.wav', 'sv-en.wav', 'mix-en-th.wav']) {
    log('Q4', { variant: 'greedy', ...(await decode(greedy, clip)) });
  }
  await memPoint('thai-after-decodes');
  await greedy.destroy();
  const t1 = now();
  const hot = await createSTT(
    thaiConfig({
      hotwordsFile: `${ROOT}/thai/hotwords.txt`,
      hotwordsScore: 1.5,
      modelingUnit: 'bpe',
      bpeVocab: `${ROOT}/thai/bpe.vocab`,
    }),
  );
  log('Q4_CREATE', { variant: 'hotwords+bpe.vocab', ms: now() - t1 });
  for (const clip of ['th0.wav', 'th1.wav', 'th2.wav']) {
    log('Q4', { variant: 'hotwords+bpe.vocab', ...(await decode(hot, clip)) });
  }
  await hot.destroy();
}

async function q5() {
  for (const language of ['', 'yue']) {
    const created = now();
    const stt = await createSTT({
      modelPath: { type: 'file', path: `${ROOT}/sensevoice` },
      modelType: 'sense_voice',
      numThreads: 4,
      modelOptions: { senseVoice: { language } },
    });
    log('Q5_CREATE', { language: language || "''", ms: now() - created });
    if (language === '') await memPoint('sensevoice-loaded');
    for (const clip of ['sv-zh.wav', 'sv-en.wav', 'sv-ja.wav', 'sv-ko.wav', 'sv-yue.wav', 'th0.wav']) {
      const r = await decode(stt, clip);
      log('Q5', { senseVoiceLanguage: language || "''", ...r });
    }
    if (language === '') await memPoint('sensevoice-after-decodes');
    await stt.destroy();
  }
}

async function q6() {
  const stt = await createSTT(whisperConfig('th'));
  await stt.setConfig({ whisperLanguage: 'th' });
  await memPoint('q6-start');
  for (const [clip, seconds] of [
    ['th0.wav', 4.23],
    ['th1.wav', 6.55],
    ['th2.wav', 5.09],
    ['th9.wav', 9.32],
    ['th9-padded.wav', 27.96],
  ] as const) {
    const r = await decode(stt, clip);
    log('Q6', { ...r, seconds, cap: Math.floor(6 * seconds), tokenDelta: Math.floor(6 * seconds) - r.tokens });
  }
  await memPoint('q6-end');
  await stt.destroy();
}

const steps: Record<string, () => Promise<void>> = { q1, q2, q3, q4, q5, q6 };

async function main() {
  let step = '';
  try {
    step = (await new File(`file://${ROOT}/cmd.txt`).text()).trim();
  } catch {
    return; // no command: the app starts as usual
  }
  const fn = steps[step];
  if (!fn) return;
  log('START', { step, at: now(), ...(await rss()) });
  try {
    await sleep(3000);
    await memPoint('baseline');
    await fn();
    log('DONE', { step, at: now(), ...(await rss()) });
  } catch (error) {
    log('ERROR', { step, message: String(error), stack: (error as Error)?.stack });
  }
}

void main();
