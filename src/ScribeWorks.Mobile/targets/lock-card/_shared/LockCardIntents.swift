import AppIntents
import Foundation

// The Live Activity buttons. They run in the app's process, so this file is linked into the app target as well as the
// widget target. The module observes the notification and drives the recorder.
extension Notification.Name {
  static let scribeWorksLockCardIntent = Notification.Name("ScribeWorksLockCardIntent")
}

private func postLockCardIntent(_ action: String) {
  NotificationCenter.default.post(
    name: .scribeWorksLockCardIntent, object: nil, userInfo: ["action": action])
}

@available(iOS 17.0, *)
struct LockCardPauseIntent: LiveActivityIntent {
  static var title: LocalizedStringResource = "Pause recording"
  func perform() async throws -> some IntentResult {
    postLockCardIntent("pause")
    return .result()
  }
}

@available(iOS 17.0, *)
struct LockCardResumeIntent: LiveActivityIntent {
  static var title: LocalizedStringResource = "Resume recording"
  func perform() async throws -> some IntentResult {
    postLockCardIntent("resume")
    return .result()
  }
}

@available(iOS 17.0, *)
struct LockCardBookmarkIntent: LiveActivityIntent {
  static var title: LocalizedStringResource = "Add a bookmark"
  func perform() async throws -> some IntentResult {
    postLockCardIntent("bookmark")
    return .result()
  }
}

@available(iOS 17.0, *)
struct LockCardStopIntent: LiveActivityIntent {
  static var title: LocalizedStringResource = "Stop recording"
  func perform() async throws -> some IntentResult {
    postLockCardIntent("stop")
    return .result()
  }
}
