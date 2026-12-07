import Foundation

/// The outcome strings of the lock-start handshake, spelled as `LockStartOutcome` in
/// `modules/lock-card/ios/LockStartStore.swift` (pinned by `src/lockStartStrings.test.ts`).
enum LockStartReply: String {
  case started
  case stopped
  case alreadyRecording
  case needsUnlock
  case beforeFirstUnlock
  case noMicPermission
  case cardsOff
  case noSpace
  case startFailed
}

/// Asked of the person before an unlock continuation (D2, D9). Used for `needsUnlock` and for a first `startFailed`.
let lockStartUnlockPrompt = "Unlock to record"

/// Said when the start still fails after the unlock (S11).
let lockStartFailedAfterUnlock = "Couldn't start recording. Another app or a call is using the microphone."

/// Dialog text per outcome (S9-S15). Only "Record", "Recording", "Paused", "Unlock to record", "Unlock once to
/// record", "Already recording" or a generic reason: never a title, a person or transcript text.
let lockStartReplyText: [LockStartReply: String] = [
  .started: "Recording",
  .stopped: "Saved",
  .alreadyRecording: "Already recording",
  .needsUnlock: lockStartUnlockPrompt,
  .beforeFirstUnlock: "Unlock once to record",
  .noMicPermission: "ScribeWorks can't use the microphone. Open the app to allow it.",
  .cardsOff: "Turn on Live Activities for ScribeWorks to record from the lock screen.",
  .noSpace: "Not enough space to record.",
  .startFailed: lockStartUnlockPrompt,
]

extension LockStartReply {
  /// True when the intent asks for an unlock and posts again, instead of replying.
  var asksForUnlock: Bool { self == .needsUnlock || self == .startFailed }
}
