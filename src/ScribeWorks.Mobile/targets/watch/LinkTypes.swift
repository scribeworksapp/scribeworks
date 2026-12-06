import Foundation

// What the watch UI knows about the phone. Pure Foundation, so swift-tests can build it.

enum LinkState: Equatable {
  case notConnected
  case connected(WatchState)
}

enum SendResult: Equatable {
  case sent
  case notConnected
  case failed
}
