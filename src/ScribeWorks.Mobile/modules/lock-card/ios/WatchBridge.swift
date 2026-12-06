import Foundation

/// Where the recorder hands the watch state it publishes (C1), after the recorder's lock is released.
protocol WatchBridge: AnyObject {
  func publish(_ state: WatchState)
}

final class NoopWatchBridge: WatchBridge {
  // TODO: replaced by the WatchConnectivity bridge, which sends the state to the Apple Watch and routes its commands.
  func publish(_ state: WatchState) {}
}

enum WatchBridges {
  static var current: WatchBridge = NoopWatchBridge()

  /// Called once at launch.
  static func activate() {
    // TODO: start the WatchConnectivity session.
  }
}

/// Passes states to `WatchBridges.current` one at a time and drops one whose `sentAtMs` is lower than the last it
/// passed, so a late, older publish can't overwrite the application context (which keeps only the last value).
final class WatchPublisher {
  static let shared = WatchPublisher()

  private let lock = NSLock()
  private var lastSentAtMs = Int64.min

  func publish(_ state: WatchState) {
    lock.lock()
    defer { lock.unlock() }
    guard state.sentAtMs > lastSentAtMs else { return }
    lastSentAtMs = state.sentAtMs
    WatchBridges.current.publish(state)
  }
}
