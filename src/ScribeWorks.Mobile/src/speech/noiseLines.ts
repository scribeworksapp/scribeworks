// A phrase quieter than this (dBFS, the phrase level of K4) counts as quiet for the silence-phrase rule.
// Picked from the paired baseline of three recorded meetings: the 1st percentile of real lines is -35.7 and the quietest
// is -37.8, while the 7 silence-phrase lines found sat between -31.0 and -7.9. No threshold below the real lines'
// 1st percentile catches any of them, so this one is deliberately conservative: it only drops a silence phrase that is
// quieter than nearly all real speech, and never a phrase at speaking level.
export const QUIET_PHRASE_DB = -36;

// Phrases Whisper makes up from silence. Compared lower-cased, with punctuation and symbols around them ignored.
const SILENCE_PHRASES: ReadonlySet<string> = new Set([
  'thank you',
  'thank you very much',
  'thank you so much',
  'thanks',
  'thanks for watching',
  'thank you for watching',
  'bye',
  'bye bye',
]);

// One bracketed or parenthesised label and nothing else, such as [static] or (laughs).
const CLOSED_LABEL = /^[[(][^[\]()]*[\])]$/;
// An opening bracket that was never closed, such as "(saw buzzing".
const OPEN_LABEL = /^[[(][^[\]()]*$/;
const MAX_UNCLOSED_LABEL_WORDS = 4;
const HAS_LETTER_OR_DIGIT = /[\p{L}\p{N}]/u;

function isLabel(text: string): boolean {
  if (CLOSED_LABEL.test(text)) return true;
  if (!OPEN_LABEL.test(text)) return false;
  return text.slice(1).trim().split(/\s+/).filter(Boolean).length <= MAX_UNCLOSED_LABEL_WORDS;
}

function isSilencePhrase(text: string): boolean {
  const words = text
    .toLowerCase()
    .replace(/[^\p{L}\p{N}'\s]/gu, ' ')
    .split(/\s+/)
    .filter(Boolean)
    .join(' ');
  return SILENCE_PHRASES.has(words);
}

// True when a decoded line is noise and must not be stored. `levelDb` is the line's phrase level, or null when unknown;
// a rule that needs the level never drops a line whose level is null.
export function isNoiseLine(text: string, levelDb: number | null): boolean {
  const trimmed = text.trim();
  if (!HAS_LETTER_OR_DIGIT.test(trimmed) && !/[[(]/.test(trimmed)) return true;
  if (isLabel(trimmed)) return true;
  return levelDb !== null && levelDb < QUIET_PHRASE_DB && isSilencePhrase(trimmed);
}
