import { languages, whisperCode } from '../core/languages/languages';
import type { Decoded, Decoder } from './types';

const tableCodes = new Set(languages.map((language) => language.code));
const codeByName = new Map(
  languages.map((language) => [language.name.toLowerCase(), language.code]),
);

// Whisper hosts report the language as a code ("th") or an English name ("thai"). Only a language of the table is kept;
// Chinese counts as Cantonese when Cantonese is on and Chinese isn't, as it does for the on-phone Whisper.
function heardAs(lang: unknown, codes: readonly string[]): string {
  const raw = typeof lang === 'string' ? lang.trim().toLowerCase() : '';
  const code = tableCodes.has(raw) ? raw : (codeByName.get(raw) ?? '');
  return code === 'zh' && codes.includes('yue') && !codes.includes('zh') ? 'yue' : code;
}

// One request for one phrase: the audio and a Whisper language hint ('' for none). It returns the text and, when the host
// says so, the language it heard.
export type PhraseRequest = (
  samples: Float32Array,
  hint: string,
) => Promise<{ text: string; lang: unknown }>;

// The part every cloud decoder shares. The phone has already cut the audio into phrases and knows when each one starts, so
// only the text and the language come back. One language on is the hint; none or several are detected, as for the
// on-phone Whisper, and a phrase heard in a language that isn't on is decoded again with the first one that is.
export function createCloudDecoder({
  modelId,
  request,
  release,
}: {
  modelId: string;
  request: PhraseRequest;
  release: () => void;
}): Decoder {
  return {
    modelId,
    async decode(samples, codes): Promise<Decoded> {
      const started = Date.now();
      const hintOf = (code: string | undefined) =>
        code === undefined ? '' : (whisperCode(code) ?? '');
      let hint = codes.length === 1 ? hintOf(codes[0]) : '';
      let result = await request(samples, hint);
      let language = heardAs(result.lang, codes);
      if (codes.length > 1 && language !== '' && !codes.includes(language)) {
        hint = hintOf(codes[0]);
        if (hint !== '') {
          result = await request(samples, hint);
          language = heardAs(result.lang, codes) || codes[0]!;
        }
      }
      return { text: result.text, language, ms: Date.now() - started };
    },
    async release() {
      release();
    },
  };
}
