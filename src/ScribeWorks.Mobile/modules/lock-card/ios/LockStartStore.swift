import Foundation
import WidgetKit

/// The nine outcomes of the lock-start handshake (C3). The raw strings are also written in
/// `targets/lock-card/_shared/LockStartReplies.swift`: the pod and `_shared` can't see each other's types, so
/// `src/lockStartStrings.test.ts` pins that both sides spell them the same.
enum LockStartOutcome: String {
  case started
  case stopped
  case alreadyRecording
  case needsUnlock
  case beforeFirstUnlock
  case noMicPermission
  case cardsOff
  case noSpace
  case startFailed
}

/// What the lock-start control reads and the recorder writes, in the App Group defaults (C3). The keys are also
/// written in `targets/lock-card/_shared/LockStartIntents.swift` (`LockStartShared`), pinned by
/// `src/lockStartStrings.test.ts`.
enum LockStartStore {
  static let groupId = "group.app.scribeworks.mobile"
  static let controlKind = "app.scribeworks.record"

  static let enabledKey = "lockStart.enabled"
  static let readyKey = "lockStart.ready"
  static let phaseKey = "lockStart.phase"
  static let startedAtMsKey = "lockStart.startedAtMs"

  private static var defaults: UserDefaults? { UserDefaults(suiteName: groupId) }

  static var enabled: Bool { defaults?.bool(forKey: enabledKey) ?? false }

  static func setEnabled(_ value: Bool) {
    defaults?.set(value, forKey: enabledKey)
  }

  /// Set at module load and at recorder init. The App Group defaults are unreadable until the first unlock after a
  /// restart, so `ready` reads as nil until then (S10).
  static func markReady() {
    defaults?.set(true, forKey: readyKey)
  }

  static var beforeFirstUnlock: Bool { defaults?.object(forKey: readyKey) == nil }

  /// Written by the recorder on every phase change, inside its lock. `startedAtMs` is 0 while idle.
  static func writePhase(_ phase: String, startedAtMs: Int) {
    defaults?.set(phase, forKey: phaseKey)
    defaults?.set(startedAtMs, forKey: startedAtMsKey)
  }

  /// Call with the recorder's lock released: reloading can call back into the app.
  static func reloadControl() {
    if #available(iOS 18.0, *) {
      ControlCenter.shared.reloadControls(ofKind: controlKind)
    }
  }
}
