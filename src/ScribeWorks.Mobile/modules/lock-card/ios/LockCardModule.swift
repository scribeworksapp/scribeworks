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
      LiveCopyHost.shared.sink.set { [weak self] name, body in self?.sendEvent(name, body) }
    }
    OnDestroy {
      LockCardRecorder.shared.setEmit(nil)
      LiveCopyHost.shared.sink.set(nil)
    }

    AsyncFunction("start") { () -> [String: Any?] in try LockCardRecorder.shared.start() }
    AsyncFunction("pause") { () in try LockCardRecorder.shared.pause() }
    AsyncFunction("resume") { () in try LockCardRecorder.shared.resume() }
    AsyncFunction("bookmark") { () in try LockCardRecorder.shared.bookmark() }
    AsyncFunction("stop") { () -> [String: Any] in try LockCardRecorder.shared.stop().asDictionary }
    AsyncFunction("discard") { () in try LockCardRecorder.shared.discard() }

    Function("getStatus") { () -> [String: Any?] in LockCardRecorder.shared.status() }

    AsyncFunction("setLiveCopyEnabled") { (enabled: Bool) in LiveCopyStore.setEnabled(enabled) }
    Function("getLiveAudio") { () -> [String: Any?]? in LiveCopyHost.shared.liveAudio() }
    AsyncFunction("liveCopies") { () -> [[String: Any]] in LiveCopyHost.shared.copies() }
    AsyncFunction("removeLiveCopy") { (id: String) in LiveCopyHost.shared.remove(id: id) }
    AsyncFunction("recoverLiveCopy") { (id: String) in try LiveCopyHost.shared.recover(id: id) }

    AsyncFunction("pendingStops") { () -> [[String: Any]] in
      // Not the one whose copy is still being settled: its end (drifted or not) goes out before the stop is seen.
      try PendingStops.shared.list().filter { !LiveCopyHost.shared.holdsBack(id: $0.id) }.map { $0.asDictionary }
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
