import AppIntents
import Foundation

// The lock-screen start intents (C3). This file is linked into the app target and the widget extension, and the
// LockCard pod can't see it: they meet only through the strings below, pinned by `src/lockStartStrings.test.ts`.
//
// The handshake, also written next to the observer in `modules/lock-card/ios/Recorder.swift`:
// - An intent posts `ScribeWorksLockStart` synchronously, so the recorder's observer runs on the posting thread.
// - `userInfo["action"]` is "start" or "toggle". `userInfo["reply"]` is an NSMutableDictionary.
// - The observer sets `reply["outcome"]` to one of the nine raw strings of `LockStartReply`. An empty reply (no
//   observer: the pod isn't loaded) means "startFailed".
// - A second post while one is being handled is serialised by the recorder's lock.

/// The App Group and the control, spelled as in `modules/lock-card/ios/LockStartStore.swift`.
enum LockStartShared {
  static let groupId = "group.app.scribeworks.mobile"
  static let controlKind = "app.scribeworks.record"

  static let enabledKey = "lockStart.enabled"
  static let readyKey = "lockStart.ready"
  static let phaseKey = "lockStart.phase"
  static let startedAtMsKey = "lockStart.startedAtMs"

  static let notificationName = "ScribeWorksLockStart"
  static let actionKey = "action"
  static let replyKey = "reply"
  static let outcomeKey = "outcome"
}

/// Posts the handshake and returns the outcome.
private func postLockStart(_ action: String) -> String {
  let reply = NSMutableDictionary()
  NotificationCenter.default.post(
    name: Notification.Name(LockStartShared.notificationName), object: nil,
    userInfo: [LockStartShared.actionKey: action, LockStartShared.replyKey: reply])
  return reply[LockStartShared.outcomeKey] as? String ?? LockStartReply.startFailed.rawValue
}

private struct NotBuiltYet: LocalizedError {
  var errorDescription: String? { "Not built yet" }
}

/// Siri, App Shortcuts and the Action button. Will post "start".
@available(iOS 18.0, *)
struct StartRecordingIntent: AudioRecordingIntent, LiveActivityIntent {
  static var title: LocalizedStringResource = "Start recording"
  func perform() async throws -> some IntentResult {
    // TODO: map every outcome to a dialog; "needsUnlock" and "startFailed" ask for an unlock.
    guard postLockStart("start") == LockStartReply.started.rawValue else { throw NotBuiltYet() }
    return .result()
  }
}

/// The control. Will post "toggle": stops while recording or paused (D1), starts otherwise.
@available(iOS 18.0, *)
struct RecordControlIntent: AudioRecordingIntent, LiveActivityIntent {
  static var title: LocalizedStringResource = "Record or stop"
  func perform() async throws -> some IntentResult {
    // TODO: map every outcome to a dialog, like StartRecordingIntent.
    guard postLockStart("toggle") == LockStartReply.started.rawValue else { throw NotBuiltYet() }
    return .result()
  }
}
