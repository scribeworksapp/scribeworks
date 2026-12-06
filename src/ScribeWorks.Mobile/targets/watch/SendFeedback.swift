import Foundation

// What the watch screen says after a tap, as a pure reducer. Pure Foundation, so swift-tests can build it.
// The view holds one FeedbackState and only runs timers (feeding timeout events), the haptic and the link calls.

/// A short line shown under the time, then cleared by a `noticeExpired` event.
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

struct FeedbackState: Equatable {
  /// Pending sends by command id. A reply or timeout changes only its own entry.
  var pending: [Int: PendingSend] = [:]
  /// The recording the Stop dialog was opened for; confirming stops that one, even if another has started since.
  var stopRecordingId: String?
  var notice: Notice?
  /// Bumped for every new notice, so an old notice timer can't clear a newer notice.
  var noticeSeq = 0
  /// The C1 timer base of the latest state, fixed when that state arrived (a redraw never recomputes it).
  var timerStartMs: Int64?
  /// The recording id of the latest phone state (empty when idle); nil before any state arrives.
  var currentRecordingId: String?
}

enum FeedbackEvent: Equatable {
  case tap(id: Int, command: String, recordingId: String, bookmarkCount: Int)
  case reply(id: Int, outcome: SendResult)
  case phoneState(WatchState, nowMs: Int64)
  case timeout(id: Int)
  case noticeExpired(seq: Int)
  case stopConfirmOpened(recordingId: String)
  case stopConfirmed
}

enum FeedbackEffect: Equatable {
  /// The view sends "stop" for this recording (through a `tap` event with a fresh id).
  case sendStop(recordingId: String)
}

enum SendFeedback {
  static func reduce(_ state: FeedbackState, _ event: FeedbackEvent) -> (FeedbackState, FeedbackEffect?) {
    var next = state
    switch event {
    case .tap(let id, let command, let recordingId, let bookmarkCount):
      // The command is still sent with its own id, but only tracked while it targets the current recording.
      if let current = state.currentRecordingId, current != recordingId { return (next, nil) }
      switch command {
      case "bookmark":
        next.pending[id] = PendingSend(kind: .bookmark, recordingId: recordingId, bookmarkCount: bookmarkCount)
      case "stop":
        next.pending[id] = PendingSend(kind: .stop, recordingId: recordingId, bookmarkCount: bookmarkCount)
      default: break
      }
      return (next, nil)

    case .reply(let id, let outcome):
      // `.sent` only means the phone replied, and the phone also replies ok to a command it ignored. So a reply
      // shows nothing; only a failed send shows a notice, and it drops only its own pending entry.
      switch outcome {
      case .sent: break
      case .failed, .notConnected:
        next.pending[id] = nil
        show(&next, .couldntReach)
      }
      return (next, nil)

    case .phoneState(let watch, let nowMs):
      next.currentRecordingId = watch.recordingId
      next.timerStartMs = timerStartMs(elapsedMs: watch.elapsedMs, sentAtMs: watch.sentAtMs, nowMs: nowMs)
      var found: Notice?
      for (id, entry) in state.pending.sorted(by: { $0.key < $1.key }) {
        // A state of a different recording drops the pending send: it targeted a recording that is gone.
        if entry.recordingId != watch.recordingId && watch.phase != "idle" {
          next.pending[id] = nil
        } else if watch.phase == "idle" {
          next.pending[id] = nil
          if entry.kind == .stop { found = .saved }
        } else if entry.kind == .bookmark, watch.bookmarkCount > entry.bookmarkCount {
          next.pending[id] = nil
          if found != .saved { found = .bookmarkAdded(watch.bookmarkCount) }
        }
      }
      if let found { show(&next, found) }
      return (next, nil)

    case .timeout(let id):
      // No matching state in time: drop that entry, with no notice.
      next.pending[id] = nil
      return (next, nil)

    case .noticeExpired(let seq):
      if seq == next.noticeSeq { next.notice = nil }
      return (next, nil)

    case .stopConfirmOpened(let recordingId):
      next.stopRecordingId = recordingId
      return (next, nil)

    case .stopConfirmed:
      guard let id = next.stopRecordingId else { return (next, nil) }
      next.stopRecordingId = nil
      return (next, .sendStop(recordingId: id))
    }
  }

  private static func show(_ state: inout FeedbackState, _ notice: Notice) {
    state.notice = notice
    state.noticeSeq += 1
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
