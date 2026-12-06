import Foundation

/// The phone's heat state. Hot means `.serious` or worse.
enum Thermal {
  private static let lock = NSLock()
  private static var observer: NSObjectProtocol?
  private static var last = false

  static func isHot(_ state: ProcessInfo.ThermalState) -> Bool {
    switch state {
    case .nominal, .fair: return false
    case .serious, .critical: return true
    @unknown default: return false  // A state this build does not know is not treated as hot, so it cannot pause transcription for good.
    }
  }

  /// Synchronous. Also starts the observer on first use, so the first `thermal` event follows a first read.
  static func isHot() -> Bool {
    start()
    return isHot(ProcessInfo.processInfo.thermalState)
  }

  /// Observes `thermalStateDidChangeNotification` once per process and emits `thermal` only when hot/cool changes.
  static func start() {
    lock.lock()
    defer { lock.unlock() }
    guard observer == nil else { return }
    last = isHot(ProcessInfo.processInfo.thermalState)
    observer = NotificationCenter.default.addObserver(
      forName: ProcessInfo.thermalStateDidChangeNotification, object: nil, queue: nil
    ) { _ in
      let hot = isHot(ProcessInfo.processInfo.thermalState)
      lock.lock()
      let changed = hot != last
      last = hot
      lock.unlock()
      if changed { SyncEvents.emit("thermal", ["hot": hot]) }
    }
  }
}
