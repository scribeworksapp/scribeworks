import ActivityKit
import ExpoModulesCore

/// The native recorder as JS sees it (C1). The recorder owns all state (`LockCardRecorder`); this only forwards.
public final class LockCardModule: Module {
  public func definition() -> ModuleDefinition {
    Name("LockCard")

    Events("onStatus", "onStopped", "onLiveAudio", "onLiveAudioEnded")

    OnCreate {
      LockStartStore.markReady()
      LockCardRecorder.shared.setEmit { [weak self] name, body in self?.sendEvent(name, body) }
    }
    OnDestroy {
      LockCardRecorder.shared.setEmit(nil)
    }

    AsyncFunction("start") { () -> [String: Any?] in try LockCardRecorder.shared.start() }
    AsyncFunction("pause") { () in try LockCardRecorder.shared.pause() }
    AsyncFunction("resume") { () in try LockCardRecorder.shared.resume() }
    AsyncFunction("bookmark") { () in try LockCardRecorder.shared.bookmark() }
    AsyncFunction("stop") { () -> [String: Any] in try LockCardRecorder.shared.stop().asDictionary }
    AsyncFunction("discard") { () in try LockCardRecorder.shared.discard() }

    Function("getStatus") { () -> [String: Any?] in LockCardRecorder.shared.status() }

    // TODO: the real readable copy replaces these.
    AsyncFunction("setLiveCopyEnabled") { (_: Bool) in }
    Function("getLiveAudio") { () -> [String: Any?]? in nil }
    AsyncFunction("liveCopies") { () -> [[String: Any]] in [] }
    AsyncFunction("removeLiveCopy") { (_: String) in }
    AsyncFunction("recoverLiveCopy") { (_: String) in }

    AsyncFunction("pendingStops") { () -> [[String: Any]] in
      try PendingStops.shared.list().map { $0.asDictionary }
    }
    AsyncFunction("ackStop") { (id: String) in
      try PendingStops.shared.ack(id: id)
    }

    AsyncFunction("setLockStartEnabled") { (enabled: Bool) in
      LockStartStore.setEnabled(enabled)
      LockStartStore.reloadControl()
    }
    AsyncFunction("lockStartStatus") { () -> [String: Any?] in
      var supported = false
      if #available(iOS 18.0, *) { supported = true }
      return ["enabled": LockStartStore.enabled, "supported": supported, "tileAdded": nil, "recordEntry": nil]
    }
    AsyncFunction("setRecordEntryEnabled") { (_: Bool) in }
    AsyncFunction("requestAddTile") { () -> String in "unsupported" }

    AsyncFunction("cardsEnabled") { () -> Bool in
      if #available(iOS 17.0, *) {
        return ActivityAuthorizationInfo().areActivitiesEnabled
      }
      return false
    }
  }
}
