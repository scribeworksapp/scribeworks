import Foundation

/// Recorded time and bookmarks of one recording. Pure: the caller passes a monotonic reading in seconds
/// (`ProcessInfo.systemUptime`), so pauses are excluded and a wall-clock change can't move the time.
struct ElapsedClock {
  static let maxBookmarks = 1000

  private var runningSince: TimeInterval?
  private var accumulated: TimeInterval = 0
  private(set) var bookmarksMs: [Int] = []

  var isRunning: Bool { runningSince != nil }

  mutating func start(at now: TimeInterval) {
    accumulated = 0
    bookmarksMs = []
    runningSince = now
  }

  mutating func pause(at now: TimeInterval) {
    guard let since = runningSince else { return }
    accumulated += now - since
    runningSince = nil
  }

  mutating func resume(at now: TimeInterval) {
    guard runningSince == nil else { return }
    runningSince = now
  }

  func elapsedSeconds(at now: TimeInterval) -> TimeInterval {
    accumulated + (runningSince.map { now - $0 } ?? 0)
  }

  func elapsedMs(at now: TimeInterval) -> Int {
    Int((elapsedSeconds(at: now) * 1000).rounded())
  }

  /// Marks the current offset. Returns false, and keeps the list as it is, once 1000 marks exist.
  @discardableResult
  mutating func addBookmark(at now: TimeInterval) -> Bool {
    guard bookmarksMs.count < Self.maxBookmarks else { return false }
    bookmarksMs.append(elapsedMs(at: now))
    return true
  }
}
