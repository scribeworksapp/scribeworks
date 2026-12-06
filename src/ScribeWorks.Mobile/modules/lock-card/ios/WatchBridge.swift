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
