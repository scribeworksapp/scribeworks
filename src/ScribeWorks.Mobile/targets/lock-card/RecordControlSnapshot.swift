import Foundation

/// What the Record control shows: the recorder's phase and start time, read from the App Group defaults. The extension
/// can't link the pod, so the key strings are copied from `modules/lock-card/ios/LockStartStore.swift` and pinned by
/// `src/recordControlKeys.test.ts`.
struct RecordControlSnapshot {
  static let groupId = "group.app.scribeworks.mobile"
  static let phaseKey = "lockStart.phase"
  static let startedAtMsKey = "lockStart.startedAtMs"

  /// "idle", "recording" or "paused".
  var phase: String
  var startedAtMs: Int

  static let idle = RecordControlSnapshot(phase: "idle", startedAtMs: 0)

  var isRunning: Bool { phase == "recording" || phase == "paused" }

  /// Reads nothing but the phase and the start time, never a title or a name. Before the first unlock the defaults
  /// are unreadable and the control reads as idle.
  static func read() -> RecordControlSnapshot {
    guard let defaults = UserDefaults(suiteName: groupId) else { return .idle }
    let phase = defaults.string(forKey: phaseKey) ?? "idle"
    return RecordControlSnapshot(phase: phase, startedAtMs: defaults.integer(forKey: startedAtMsKey))
  }
}
