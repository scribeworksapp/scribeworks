// Hotwords of the transducer models, Parakeet and the Thai model (D7, D17): the phone's write-as words, written beside the model and handed to the recogniser.

// The file system the hotwords need, so the logic runs under Vitest and Jest.
export interface HotwordFiles {
  exists(path: string): Promise<boolean>;
  read(path: string): Promise<string>;
  write(path: string, text: string): Promise<void>;
}

export interface HotwordOptions {
  hotwordsFile: string;
  bpeVocab: string;
}

const WORD_START = '▁';

// The characters the model's tokens can write: every character of every piece in tokens.txt ("piece id" per line).
function spellable(tokensText: string): Set<string> {
  const chars = new Set<string>();
  for (const line of tokensText.split('\n')) {
    const space = line.lastIndexOf(' ');
    const piece = space > 0 ? line.slice(0, space) : line;
    for (const char of piece.split(WORD_START).join('')) chars.add(char);
  }
  return chars;
}

// One write-as per line, in the order given, without repeats. Upper-casing is not applied. A word is left out when its
// characters are not all ones the model's tokens can spell.
export function hotwordsText(words: readonly string[], tokensText: string): string {
  const chars = spellable(tokensText);
  const seen = new Set<string>();
  const lines: string[] = [];
  for (const raw of words) {
    const word = raw.trim();
    if (!word || seen.has(word)) continue;
    seen.add(word);
    if ([...word].every((char) => char === ' ' || chars.has(char))) lines.push(word);
  }
  return lines.join('\n');
}

// D17: hotwords go to the recogniser only when a bpe.vocab file sits beside the model (checked by the file itself,
// because a missing bpeVocab makes the engine skip hotwords silently). Returns null when there is nothing to pass:
// no words, no bpe.vocab, or no word the model can spell.
export async function prepareHotwords(
  directory: string,
  words: readonly string[],
  files: HotwordFiles,
): Promise<HotwordOptions | null> {
  if (words.length === 0) return null;
  const bpeVocab = `${directory}/bpe.vocab`;
  if (!(await files.exists(bpeVocab))) return null;
  const text = hotwordsText(words, await files.read(`${directory}/tokens.txt`));
  if (!text) return null;
  const hotwordsFile = `${directory}/hotwords.txt`;
  await files.write(hotwordsFile, `${text}\n`);
  return { hotwordsFile, bpeVocab };
}
