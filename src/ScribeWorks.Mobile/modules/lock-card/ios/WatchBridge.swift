import Foundation
import WatchConnectivity

/// Where the recorder hands the watch state it publishes (C1), after the recorder's lock is released.
///
/// `WatchPublisher` calls `publish` while holding its own lock, so an implementation must never call into
/// `LockCardRecorder` or post `.scribeWorksLockCardIntent` synchronously from `publish`: it stores the state and hands
/// it to the session, nothing else.
protocol WatchBridge: AnyObject {
  func publish(_ state: WatchState)
}

final class NoopWatchBridge: WatchBridge {
  // TODO: replaced by the WatchConnectivity bridge, which sends the state to the Apple Watch and routes its commands.
  func publish(_ state: WatchState) {}
}

enum WatchBridges {
  static var current: WatchBridge = WCSession.isSupported() ? WatchSessionBridge() : NoopWatchBridge()

  /// Called once at launch.
  static func activate() {
    (current as? WatchSessionBridge)?.activate()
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
