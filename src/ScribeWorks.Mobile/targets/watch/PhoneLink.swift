import SwiftUI

/// The watch's view of the phone. `LinkState` and `SendResult` live in `LinkTypes.swift`.
protocol PhoneLink: ObservableObject {
  var state: LinkState { get }
  /// One send, never retried (a late Stop or Bookmark would land at the wrong moment).
  func send(_ command: String, recordingId: String) async -> SendResult
}

final class OfflinePhoneLink: PhoneLink {
  // Preview and fallback link: always not connected. The real link is SessionPhoneLink, made by PhoneLinks.make().
  let state: LinkState = .notConnected

  func send(_ command: String, recordingId: String) async -> SendResult {
    .notConnected
  }
}

enum PhoneLinks {
  /// Call once per process: WCSession has one delegate.
  static func make() -> SessionPhoneLink {
    SessionPhoneLink()
  }
}
