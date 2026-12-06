import Foundation

// What the watch screen says after a tap, and the clock clamp. Pure Foundation, so swift-tests can build it.

/// A short line shown under the time, then cleared by `RootView`.
enum Notice: Equatable {
  case bookmarkAdded(Int)
  case saved
  case couldntReach
}

/// A Bookmark or Stop that was sent and has not yet been confirmed by a state from the phone.
struct PendingSend: Equatable {
  enum Kind: Equatable { case bookmark, stop }
  let kind: Kind
  let recordingId: String
  /// The bookmark count on screen when the tap happened.
  let bookmarkCount: Int
}

/// The result of looking at a new phone state while a send is pending.
struct FeedbackStep: Equatable {
  let notice: Notice?
  let pending: PendingSend?
}

enum SendFeedback {
  /// `.sent` only means the phone replied, and the phone also replies ok to a command it ignored. So a reply shows
  /// nothing; only a failed send shows a notice.
  static func notice(after result: SendResult) -> Notice? {
    switch result {
    case .sent: return nil
    case .failed, .notConnected: return .couldntReach
    }
  }

  /// "Bookmark N added" when a state for the same recording arrives with a higher count; "Saved" when idle arrives
  /// after a stop. A state of a different recording drops the pending send. Anything else keeps waiting; the caller
  /// drops it after 3 s with no notice.
  static func step(pending: PendingSend?, state: WatchState) -> FeedbackStep {
    guard let pending else { return FeedbackStep(notice: nil, pending: nil) }
    if state.phase == "idle" {
      return pending.kind == .stop
        ? FeedbackStep(notice: .saved, pending: nil) : FeedbackStep(notice: nil, pending: nil)
    }
    if state.recordingId != pending.recordingId { return FeedbackStep(notice: nil, pending: nil) }
    if pending.kind == .bookmark, state.bookmarkCount > pending.bookmarkCount {
      return FeedbackStep(notice: .bookmarkAdded(state.bookmarkCount), pending: nil)
    }
    return FeedbackStep(notice: nil, pending: pending)
  }

  /// C1: the displayed time is never less than `elapsedMs`. A watch clock behind `sentAtMs` adds nothing.
  static func displayElapsedMs(elapsedMs: Int64, sentAtMs: Int64, nowMs: Int64) -> Int64 {
    elapsedMs + max(0, nowMs - sentAtMs)
  }

  /// The start for `Text(timerInterval:)`: now minus the displayed time, so it counts up from at least `elapsedMs`.
  static func timerStartMs(elapsedMs: Int64, sentAtMs: Int64, nowMs: Int64) -> Int64 {
    min(nowMs, sentAtMs) - elapsedMs
  }
}
