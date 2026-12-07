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

// Handshake rules, as the code below and the recorder implement them:
// - Exactly one outcome per post. An empty reply means "startFailed".
// - No timeout: the post is synchronous and the observer answers on the same thread before it returns, so there
//   is no late reply to drop. A reply can't arrive twice, because the dictionary is read once, after the post.
// - The foreground continuation posts again and so re-runs every check; it doesn't reuse the first answer.
// - Two posts in a row: the recorder holds one serial lock for the whole check-and-act, so they run in turn. The second gets "alreadyRecording" (start), or
//   "stopped" / "started" (toggle), whichever the recorder's phase then says.

#if SCRIBEWORKS_APP
/// The reply for the post after the unlock: the checks run fresh. Anything but a start or a stop is a failure, and
/// "startFailed" or "needsUnlock" here is S11 (the person unlocked, and the start still can't go ahead).
private func dialogTextAfterUnlock(_ action: String) -> String {
  let reply = LockStartReply(rawValue: postLockStart(action)) ?? .startFailed
  return reply.asksForUnlock ? lockStartFailedAfterUnlock : (lockStartReplyText[reply] ?? lockStartFailedAfterUnlock)
}

#endif

/// The reply for a post: the dialog text, or nil when the person must unlock and the intent posts again.
private func dialogText(for outcome: String) -> String? {
  let reply = LockStartReply(rawValue: outcome) ?? .startFailed
  return reply.asksForUnlock ? nil : lockStartReplyText[reply]
}

/// Siri, App Shortcuts and the Action button. Posts "start".
@available(iOS 18.0, *)
struct StartRecordingIntent: AudioRecordingIntent, LiveActivityIntent {
  static var title: LocalizedStringResource = "Start recording"
  func perform() async throws -> some IntentResult & ProvidesDialog {
    if let text = dialogText(for: postLockStart("start")) {
      return .result(dialog: IntentDialog(stringLiteral: text))
    }
    #if SCRIBEWORKS_APP
    try await requestToContinueInForeground(IntentDialog(stringLiteral: lockStartUnlockPrompt))
    return .result(dialog: IntentDialog(stringLiteral: dialogTextAfterUnlock("start")))
    #else
    // The widget extension's copy never runs: these intents run in the app process. ForegroundContinuableIntent is
    // unavailable in app extensions, so the continuation is compiled into the app target only.
    return .result(dialog: IntentDialog(stringLiteral: lockStartUnlockPrompt))
    #endif
  }
}

#if SCRIBEWORKS_APP
@available(iOS 18.0, *)
extension StartRecordingIntent: ForegroundContinuableIntent {}
#endif

/// The control. Posts "toggle": stops while recording or paused (D1), starts otherwise.
@available(iOS 18.0, *)
struct RecordControlIntent: AudioRecordingIntent, LiveActivityIntent {
  static var title: LocalizedStringResource = "Record or stop"
  func perform() async throws -> some IntentResult & ProvidesDialog {
    if let text = dialogText(for: postLockStart("toggle")) {
      return .result(dialog: IntentDialog(stringLiteral: text))
    }
    #if SCRIBEWORKS_APP
    try await requestToContinueInForeground(IntentDialog(stringLiteral: lockStartUnlockPrompt))
    return .result(dialog: IntentDialog(stringLiteral: dialogTextAfterUnlock("toggle")))
    #else
    // The widget extension's copy never runs: these intents run in the app process. ForegroundContinuableIntent is
    // unavailable in app extensions, so the continuation is compiled into the app target only.
    return .result(dialog: IntentDialog(stringLiteral: lockStartUnlockPrompt))
    #endif
  }
}

#if SCRIBEWORKS_APP
@available(iOS 18.0, *)
extension RecordControlIntent: ForegroundContinuableIntent {}
#endif
