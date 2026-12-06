import ActivityKit
import ExpoModulesCore

final class NotBuiltException: Exception {
  override var code: String { "ERR_LOCK_CARD_NOT_BUILT" }
  override var reason: String { "The iOS recorder is not built yet" }
}

/// The native recorder as JS sees it (C1). The recorder and the Live Activity are stubs for now: only the status,
/// the pending-stops file and `cardsEnabled` are real.
public final class LockCardModule: Module {
  private static let idleStatus: [String: Any?] = [
    "phase": "idle",
    "id": nil,
    "elapsedMs": 0,
    "meteringDb": nil,
    "bookmarkCount": 0
  ]

  public func definition() -> ModuleDefinition {
    Name("LockCard")

    Events("onStatus", "onStopped")

    // TODO: start AVAudioRecorder and the Live Activity.
    AsyncFunction("start") { () -> [String: Any?] in
      throw NotBuiltException()
    }
    AsyncFunction("pause") { () in throw NotBuiltException() }
    AsyncFunction("resume") { () in throw NotBuiltException() }
    AsyncFunction("bookmark") { () in throw NotBuiltException() }
    AsyncFunction("stop") { () -> [String: Any] in
      throw NotBuiltException()
    }
    AsyncFunction("discard") { () in throw NotBuiltException() }

    // TODO: read the recorder's state.
    Function("getStatus") { () -> [String: Any?] in
      Self.idleStatus
    }

    AsyncFunction("pendingStops") { () -> [[String: Any]] in
      try PendingStops.shared.list().map { $0.asDictionary }
    }
    AsyncFunction("ackStop") { (id: String) in
      try PendingStops.shared.ack(id: id)
    }

    AsyncFunction("cardsEnabled") { () -> Bool in
      if #available(iOS 17.0, *) {
        return ActivityAuthorizationInfo().areActivitiesEnabled
      }
      return false
    }
  }
}
