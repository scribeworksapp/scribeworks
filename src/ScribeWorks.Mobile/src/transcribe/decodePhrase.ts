import type { LanguageSpan } from '../core/languages/spans';
import { codesAt } from '../core/languages/spans';
import { cutAtTurns } from '../core/speakers/turnCut';
import type { SpeakerTurnOf } from '../core/speakers/turnCut';
import { phraseGain } from '../speech/phraseGain';
import { phraseLevelDb } from '../speech/phraseLevel';
import { TARGET_RATE } from '../speech/phraseSegmenter';
import { decodeWithRetry } from '../speech/thinRetry';
import type { Decoder, Phrase } from '../speech/types';

export interface DecodedPiece {
  startMs: number;
  endMs: number;
  text: string;
  language?: string;
  levelDb: number | null;
  // The languages the piece was decoded with.
  codes: readonly string[];
}

export interface DecodePhraseInput {
  engine: Decoder;
  phrase: Phrase;
  // The turns the speakers are named by. They also cut the phrase where the speaker changes, unless cutTurns does;
  // undefined decodes it whole.
  turns: SpeakerTurnOf[] | undefined;
  // Cuts the phrase instead of turns.
  cutTurns?: SpeakerTurnOf[];
  languages: readonly LanguageSpan[];
  modelId: string;
  // Called with each piece that has text, as soon as it is decoded and before keepGoing is asked.
  onPiece?(piece: DecodedPiece): void;
  // Asked after each piece; no ends the phrase there.
  keepGoing(): boolean;
}

export interface DecodedPhrase {
  // Only the pieces that have text.
  pieces: DecodedPiece[];
  decodeMs: number;
  // The end of the last piece decoded, text or not.
  stoppedAtMs: number;
}

const sampleAt = (ms: number) => Math.round((ms * TARGET_RATE) / 1000);

export async function decodePhrase({
  engine,
  phrase,
  turns,
  cutTurns,
  languages,
  modelId,
  onPiece,
  keepGoing,
}: DecodePhraseInput): Promise<DecodedPhrase> {
  const cutBy = cutTurns ?? turns;
  const cuts = cutBy
    ? cutAtTurns({ startMs: phrase.startedAtMs, endMs: phrase.endedAtMs }, cutBy)
    : [{ startMs: phrase.startedAtMs, endMs: phrase.endedAtMs }];
  const pieces: DecodedPiece[] = [];
  let decodeMs = 0;
  let stoppedAtMs = phrase.startedAtMs;
  for (const cut of cuts) {
    const raw =
      cuts.length === 1
        ? phrase.samples
        : phrase.samples.subarray(
            sampleAt(cut.startMs - phrase.startedAtMs),
            sampleAt(cut.endMs - phrase.startedAtMs),
          );
    const codes = codesAt(languages, cut.startMs);
    const decoded = await decodeWithRetry(
      (samples) => engine.decode(samples, codes),
      raw,
      phraseGain(raw),
      modelId,
    );
    decodeMs += decoded.ms;
    stoppedAtMs = cut.endMs;
    if (decoded.text) {
      const piece: DecodedPiece = {
        startMs: cut.startMs,
        endMs: cut.endMs,
        text: decoded.text,
        levelDb: phraseLevelDb(raw),
        codes,
      };
      if (decoded.language) piece.language = decoded.language;
      pieces.push(piece);
      onPiece?.(piece);
    }
    if (!keepGoing()) break;
  }
  return { pieces, decodeMs, stoppedAtMs };
}
