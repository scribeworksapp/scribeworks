import ActivityKit
import Foundation

/// What the recorder tells the Live Activity. A protocol so the recorder compiles and runs on iOS 16, where there is
/// no Activity.
protocol RecordingActivity: AnyObject {
  func begin(phase: String, elapsedSeconds: Double, bookmarkCount: Int)
  func update(phase: String, elapsedSeconds: Double, bookmarkCount: Int)
  /// Shows the final length with a stopped clock, then removes the card `lingerSeconds` later.
  func finish(elapsedSeconds: Double, bookmarkCount: Int, lingerSeconds: TimeInterval)
  func endNow()
}

/// Starts, updates and ends the Live Activity. Updates run one after the other, in call order. A failure to start
/// (Live Activities off) leaves the recording alone.
@available(iOS 17.0, *)
final class LiveActivityController: RecordingActivity {
  private var activity: Activity<LockCardAttributes>?
  private var tail: Task<Void, Never>?
  private let lock = NSLock()

  func begin(phase: String, elapsedSeconds: Double, bookmarkCount: Int) {
    guard ActivityAuthorizationInfo().areActivitiesEnabled else { return }
    let content = ActivityContent(
      state: Self.state(phase: phase, elapsedSeconds: elapsedSeconds, bookmarkCount: bookmarkCount),
      staleDate: nil)
    lock.lock()
    defer { lock.unlock() }
    activity = try? Activity.request(attributes: LockCardAttributes(), content: content, pushType: nil)
  }

  func update(phase: String, elapsedSeconds: Double, bookmarkCount: Int) {
    let content = ActivityContent(
      state: Self.state(phase: phase, elapsedSeconds: elapsedSeconds, bookmarkCount: bookmarkCount),
      staleDate: nil)
    enqueue { activity in await activity.update(content) }
  }

  func finish(elapsedSeconds: Double, bookmarkCount: Int, lingerSeconds: TimeInterval) {
    let content = ActivityContent(
      state: Self.state(phase: "saved", elapsedSeconds: elapsedSeconds, bookmarkCount: bookmarkCount),
      staleDate: nil)
    let endAt = Date().addingTimeInterval(lingerSeconds)
    enqueue { activity in await activity.end(content, dismissalPolicy: .after(endAt)) }
    release()
  }

  func endNow() {
    enqueue { activity in await activity.end(nil, dismissalPolicy: .immediate) }
    release()
  }

  /// A paused or saved card carries the frozen length; a running one counts from `timerStart`.
  private static func state(phase: String, elapsedSeconds: Double, bookmarkCount: Int)
    -> LockCardAttributes.ContentState
  {
    LockCardAttributes.ContentState(
      phase: phase,
      timerStart: Date().addingTimeInterval(-elapsedSeconds),
      pausedElapsedSeconds: phase == "recording" ? nil : elapsedSeconds,
      bookmarkCount: bookmarkCount)
  }

  private func enqueue(_ work: @escaping (Activity<LockCardAttributes>) async -> Void) {
    lock.lock()
    defer { lock.unlock() }
    guard let activity else { return }
    let previous = tail
    tail = Task {
      await previous?.value
      await work(activity)
    }
  }

  private func release() {
    lock.lock()
    defer { lock.unlock() }
    activity = nil
  }
}
