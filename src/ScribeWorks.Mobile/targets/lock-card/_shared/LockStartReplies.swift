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

/// Dialog text per outcome. Only "Record", "Recording", "Paused", "Unlock to record", "Unlock once to record",
/// "Already recording" or a generic reason: never a title, a person or transcript text.
// TODO: fill the mapping when the intents are built.
let lockStartReplyText: [LockStartReply: String] = [:]
