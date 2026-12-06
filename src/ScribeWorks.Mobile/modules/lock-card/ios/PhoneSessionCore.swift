import Foundation

/// What `PhoneSessionCore` needs from a WatchConnectivity session. `WatchSessionBridge` adapts `WCSession` to it; tests
/// use a fake.
protocol PhoneSessionPort: AnyObject {
  var isActivated: Bool { get }
  var isPaired: Bool { get }
  var isWatchAppInstalled: Bool { get }
  func activate()
  func updateContext(_ data: Data) throws
}

/// The iPhone side of the watch link, without WatchConnectivity (C1, C2, C5). Pure Foundation, thread-safe: the session
/// calls in on its own queue.
///
/// - Publishing stores the latest state and sends it as the application context when the session is activated, paired
///   and the watch app is installed; otherwise it is kept and sent when that changes.
/// - A command goes through the gate; an accepted one is handed to `post` (action, recordingId), outside any lock here.
///   The reply is always `["ok": true]`, called exactly once. It carries no state.
final class PhoneSessionCore {
  private let port: PhoneSessionPort
  private let gate: WatchCommandGate
  private let now: () -> Int
  private let post: (String, String) -> Void

  private let lock = NSLock()
  private var activated = false
  private var lastState: Data?

  init(
    port: PhoneSessionPort, gate: WatchCommandGate = WatchCommandGate(), now: @escaping () -> Int,
    post: @escaping (String, String) -> Void
  ) {
    self.port = port
    self.gate = gate
    self.now = now
    self.post = post
  }

  /// Activates the session, once.
  func activate() {
    lock.lock()
    let first = !activated
    activated = true
    lock.unlock()
    if first { port.activate() }
  }

  /// Keeps `state` as the latest and sends it when the watch can receive it.
  func publish(_ state: WatchState) {
    let data = WatchProtocol.encode(state)
    lock.lock()
    defer { lock.unlock() }
    lastState = data
    sendLastLocked()
  }

  /// Activation finished, or the pairing or the watch app's installation changed: send the last state.
  func sessionStateDidChange() {
    lock.lock()
    defer { lock.unlock() }
    sendLastLocked()
  }

  /// `commandData` is the message's `command` value (C2 bytes), or nil when it has none.
  func handleCommand(_ commandData: Data?, reply: ([String: Any]) -> Void) {
    defer { reply(["ok": true]) }
    guard let commandData, let command = gate.accept(commandData, nowMs: now()) else { return }
    post(command.command, command.recordingId)
  }

  private func sendLastLocked() {
    guard let data = lastState, port.isActivated, port.isPaired, port.isWatchAppInstalled else { return }
    // A failed update is dropped: the next state replaces it.
    try? port.updateContext(data)
  }
}
