import Foundation
import WatchConnectivity
import Combine

/// Adapts `WCSession` to the core's port.
private final class WCSessionPort: WatchSessionPort {
  let session: WCSession

  init(_ session: WCSession) {
    self.session = session
  }

  var isReachable: Bool { session.isReachable }

  var receivedContext: Data? { session.receivedApplicationContext["state"] as? Data }

  func send(_ message: Data, reply: @escaping ([String: Any]) -> Void, error: @escaping (Error) -> Void) {
    session.sendMessage(["command": message], replyHandler: reply, errorHandler: error)
  }
}

/// The real `PhoneLink`. WCSession has one delegate, so make exactly one per process. Delegate callbacks arrive on a
/// background queue; `state` is only ever set on the main queue.
final class SessionPhoneLink: NSObject, PhoneLink, WCSessionDelegate {
  @Published private(set) var state: LinkState = .notConnected
  private let core: WatchLinkCore

  override init() {
    core = WatchLinkCore(port: WCSessionPort(WCSession.default))
    super.init()
    guard WCSession.isSupported() else { return }
    WCSession.default.delegate = self
    WCSession.default.activate()
  }

  func send(_ command: String, recordingId: String) async -> SendResult {
    await core.send(command, recordingId: recordingId)
  }

  private func publish(_ next: LinkState) {
    DispatchQueue.main.async { self.state = next }
  }

  func session(
    _ session: WCSession, activationDidCompleteWith activationState: WCSessionActivationState, error: Error?
  ) {
    guard activationState == .activated else { return }
    publish(core.activated())
  }

  func session(_ session: WCSession, didReceiveApplicationContext applicationContext: [String: Any]) {
    guard let data = applicationContext["state"] as? Data else { return }
    publish(core.contextReceived(data))
  }

  func sessionReachabilityDidChange(_ session: WCSession) {
    publish(core.reachabilityChanged())
  }
}
