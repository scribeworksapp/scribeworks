export interface Language {
  code: string;
  name: string;
  nativeName: string;
}

const table: Language[] = [
  { code: 'bg', name: 'Bulgarian', nativeName: 'Български' },
  { code: 'hr', name: 'Croatian', nativeName: 'Hrvatski' },
  { code: 'cs', name: 'Czech', nativeName: 'Čeština' },
  { code: 'da', name: 'Danish', nativeName: 'Dansk' },
  { code: 'nl', name: 'Dutch', nativeName: 'Nederlands' },
  { code: 'en', name: 'English', nativeName: 'English' },
  { code: 'et', name: 'Estonian', nativeName: 'Eesti' },
  { code: 'fi', name: 'Finnish', nativeName: 'Suomi' },
  { code: 'fr', name: 'French', nativeName: 'Français' },
  { code: 'de', name: 'German', nativeName: 'Deutsch' },
  { code: 'el', name: 'Greek', nativeName: 'Ελληνικά' },
  { code: 'hi', name: 'Hindi', nativeName: 'हिन्दी' },
  { code: 'hu', name: 'Hungarian', nativeName: 'Magyar' },
  { code: 'id', name: 'Indonesian', nativeName: 'Bahasa Indonesia' },
  { code: 'it', name: 'Italian', nativeName: 'Italiano' },
  { code: 'ja', name: 'Japanese', nativeName: '日本語' },
  { code: 'ko', name: 'Korean', nativeName: '한국어' },
  { code: 'lv', name: 'Latvian', nativeName: 'Latviešu' },
  { code: 'lt', name: 'Lithuanian', nativeName: 'Lietuvių' },
  { code: 'mt', name: 'Maltese', nativeName: 'Malti' },
  { code: 'pl', name: 'Polish', nativeName: 'Polski' },
  { code: 'pt', name: 'Portuguese', nativeName: 'Português' },
  { code: 'ro', name: 'Romanian', nativeName: 'Română' },
  { code: 'ru', name: 'Russian', nativeName: 'Русский' },
  { code: 'sk', name: 'Slovak', nativeName: 'Slovenčina' },
  { code: 'sl', name: 'Slovenian', nativeName: 'Slovenščina' },
  { code: 'es', name: 'Spanish', nativeName: 'Español' },
  { code: 'sv', name: 'Swedish', nativeName: 'Svenska' },
  { code: 'th', name: 'Thai', nativeName: 'ไทย' },
  { code: 'uk', name: 'Ukrainian', nativeName: 'Українська' },
  { code: 'vi', name: 'Vietnamese', nativeName: 'Tiếng Việt' },
  { code: 'yue', name: 'Cantonese', nativeName: '粵語' },
  { code: 'zh', name: 'Chinese', nativeName: '中文' },
];

export const languages: readonly Language[] = Object.freeze(
  [...table].sort((a, b) => a.name.localeCompare(b.name)),
);

const byCode = new Map(languages.map((language) => [language.code, language]));

export function languageName(code: string): string {
  return byCode.get(code)?.name ?? code;
}

export function languageTag(code: string): string {
  return code.toUpperCase();
}

// Whisper has no Cantonese, so it gets Chinese (D15). A code Whisper doesn't have ends the app's process inside the
// engine, so this is the only way a code reaches it.
export function whisperCode(code: string): string | null {
  if (code === 'yue') return 'zh';
  return byCode.has(code) ? code : null;
}

// Average characters (code points) in a spoken word; 0 for a script written with spaces. Same ranges as the server's
// SpeechLength.CharactersPerWord.
function charactersPerWord(code: number): number {
  if (code >= 0x0e00 && code <= 0x0e7f) return 4.5; // Thai
  if (code >= 0x0e80 && code <= 0x0eff) return 4.5; // Lao
  if (code >= 0x1000 && code <= 0x109f) return 5.0; // Burmese
  if (code >= 0x1780 && code <= 0x17ff) return 5.0; // Khmer
  if (code >= 0x3040 && code <= 0x30ff) return 2.5; // Hiragana and Katakana
  if (code >= 0x3400 && code <= 0x4dbf) return 1.7; // Han (extension A)
  if (code >= 0x4e00 && code <= 0x9fff) return 1.7; // Han
  if (code >= 0x20000 && code <= 0x2a6df) return 1.7; // Han (extension B)
  return 0;
}

const LETTER_OR_DIGIT = /^[\p{L}\p{Nd}]$/u;
const WHITESPACE = /^\s$/u;

// How much speech a text holds, in "words", the same in every language (D18). Unrounded.
export function speechWords(text: string): number {
  let words = 0;
  let inWord = false;
  const characters = new Map<number, number>();
  for (const char of text) {
    const perWord = charactersPerWord(char.codePointAt(0) ?? 0);
    if (perWord > 0) {
      characters.set(perWord, (characters.get(perWord) ?? 0) + 1);
      inWord = false;
    } else if (WHITESPACE.test(char)) {
      inWord = false;
    } else if (LETTER_OR_DIGIT.test(char) && !inWord) {
      words += 1;
      inWord = true;
    }
  }
  let total = words;
  for (const [perWord, count] of characters) total += count / perWord;
  return total;
}
