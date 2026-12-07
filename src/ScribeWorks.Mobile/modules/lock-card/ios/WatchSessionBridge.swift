import Foundation
import WatchConnectivity

/// `PhoneSessionPort` over the default `WCSession`.
private final class WCSessionPort: PhoneSessionPort {
  private let session = WCSession.default

  var isActivated: Bool { session.activationState == .activated }
  var isPaired: Bool { session.isPaired }
  var isWatchAppInstalled: Bool { session.isWatchAppInstalled }

  func activate() { session.activate() }

  func updateContext(_ data: Data) throws {
    try session.updateApplicationContext(["state": data])
  }
}

/// Adapts `WCSession` and its delegate to `PhoneSessionCore`. The logic is in the core; this only moves values between
/// them.
final class WatchSessionBridge: NSObject, WCSessionDelegate, WatchBridge {
  private let core = PhoneSessionCore(
    port: WCSessionPort(),
    now: { Int(Date().timeIntervalSince1970 * 1000) },
    post: { action, recordingId in
      // Same path as the Live Activity buttons. The recorder checks the recording id under its own lock.
      DispatchQueue.main.async {
        NotificationCenter.default.post(
          name: .scribeWorksLockCardIntent, object: nil,
          userInfo: ["action": action, "recordingId": recordingId])
      }
    })

  /// Sets the delegate and activates the session, once.
  func activate() {
    guard WCSession.isSupported() else { return }
    WCSession.default.delegate = self
    core.activate()
  }

  func publish(_ state: WatchState) {
    core.publish(state)
  }

  // MARK: WCSessionDelegate

  func session(
    _ session: WCSession, activationDidCompleteWith activationState: WCSessionActivationState, error: Error?
  ) {
    core.sessionStateDidChange()
  }

  func sessionWatchStateDidChange(_ session: WCSession) {
    core.sessionStateDidChange()
  }

  func sessionDidBecomeInactive(_ session: WCSession) {}

  func sessionDidDeactivate(_ session: WCSession) {
    // The watch was switched: activate again for the new one.
    session.activate()
  }

  func session(
    _ session: WCSession, didReceiveMessage message: [String: Any], replyHandler: @escaping ([String: Any]) -> Void
  ) {
    core.handleCommand(message["command"] as? Data, reply: replyHandler)
  }

  func session(_ session: WCSession, didReceiveMessage message: [String: Any]) {
    core.handleCommand(message["command"] as? Data, reply: { _ in })
  }
}
