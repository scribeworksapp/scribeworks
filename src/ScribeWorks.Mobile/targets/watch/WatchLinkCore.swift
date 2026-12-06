import Foundation

/// The slice of `WCSession` the link needs. `SessionPhoneLink` adapts the real session; tests use a fake.
protocol WatchSessionPort: AnyObject {
  var isReachable: Bool { get }
  /// The raw C1 bytes of the latest application context, if one has arrived.
  var receivedContext: Data? { get }
  /// One `sendMessage`. Exactly one of the callbacks normally fires; the core copes if both do.
  func send(_ message: Data, reply: @escaping ([String: Any]) -> Void, error: @escaping (Error) -> Void)
}

/// Resumes its continuation the first time it is asked, and ignores every later call.
private final class ResumeOnce {
  private let lock = NSLock()
  private var continuation: CheckedContinuation<SendResult, Never>?

  init(_ continuation: CheckedContinuation<SendResult, Never>) {
    self.continuation = continuation
  }

  func resume(_ value: SendResult) {
    lock.lock()
    let pending = continuation
    continuation = nil
    lock.unlock()
    pending?.resume(returning: value)
  }
}

/// The watch's link logic without WatchConnectivity: what state to show, and one send. Callbacks arrive on any thread.
final class WatchLinkCore {
  private let port: WatchSessionPort
  private let makeId: () -> String
  private let nowMs: () -> Int
  private let lock = NSLock()
  private var latest: WatchState?
  /// True once a state has arrived since the iPhone was last seen unreachable.
  private var contextSinceLoss = false

  init(
    port: WatchSessionPort,
    makeId: @escaping () -> String = { UUID().uuidString },
    nowMs: @escaping () -> Int = { Int(Date().timeIntervalSince1970 * 1000) }
  ) {
    self.port = port
    self.makeId = makeId
    self.nowMs = nowMs
  }

  /// Call when the session has activated: reads the context the iPhone left behind.
  func activated() -> LinkState {
    if let data = port.receivedContext { return contextReceived(data) }
    return current()
  }

  /// Applies a state by C1's ordering. Bytes that don't decode keep the old state.
  func contextReceived(_ data: Data) -> LinkState {
    lock.lock()
    if let incoming = WatchProtocol.decodeState(data) {
      latest = StateOrder.apply(current: latest, incoming: incoming)
      contextSinceLoss = true
    }
    lock.unlock()
    return current()
  }

  func reachabilityChanged() -> LinkState {
    if !port.isReachable {
      lock.lock()
      contextSinceLoss = false
      lock.unlock()
    }
    return current()
  }

  /// Not connected while the iPhone is unreachable and nothing has arrived since it was lost. A reachable iPhone that
  /// hasn't sent a state yet is idle.
  func current() -> LinkState {
    let reachable = port.isReachable
    lock.lock()
    defer { lock.unlock() }
    if !reachable && !contextSinceLoss { return .notConnected }
    return .connected(latest ?? WatchState(phase: "idle", recordingId: "", elapsedMs: 0, sentAtMs: 0, bookmarkCount: 0))
  }

  /// One send, never retried. Not reachable returns `.notConnected` without sending.
  func send(_ command: String, recordingId: String) async -> SendResult {
    guard port.isReachable else { return .notConnected }
    let message = WatchProtocol.encode(
      WatchCommand(id: makeId(), command: command, recordingId: recordingId, sentAtMs: Int64(nowMs())))
    return await withCheckedContinuation { continuation in
      let once = ResumeOnce(continuation)
      port.send(
        message,
        reply: { once.resume(result(reply: $0, error: nil)) },
        error: { once.resume(result(reply: nil, error: $0)) })
    }
  }
}
