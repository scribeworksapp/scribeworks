// The only place the speaker numbers live. The C# twin is Features/Speakers/Engine/SpeakerTuning.cs.
export const WINDOW_MS = 600_000;
export const JOIN_THRESHOLD = 0.5;
/** Two voices of one window that both spoke this long in it join only at APART_THRESHOLD or more. */
export const APART_SECONDS = 45;
export const APART_THRESHOLD = 0.7;
export const FOLD_MIN_SHARE = 0.02;
export const FOLD_MIN_SECONDS = 10;
export const MIN_PIECE_MS = 1000;
export const SPEAKERS_SHARE = 0.4;
export const MIN_PHONE_RAM_BYTES = 0;
