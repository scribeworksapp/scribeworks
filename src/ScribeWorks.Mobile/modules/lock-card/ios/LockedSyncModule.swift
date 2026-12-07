import Foundation
import ExpoModulesCore

/// What the lock-screen card shows (C1 `CardPayload`). JS owns every word; native only displays them.
struct CardAction: Record {
  @Field var id: String = ""
  @Field var label: String = ""
}

struct CardPayload: Record {
  @Field var title: String = ""
  @Field var text: String = ""
  @Field var progress: Double? = nil
  @Field var ongoing: Bool = false
  @Field var action: CardAction? = nil
}

/// What the lock-screen widgets show (C1 `WidgetSnapshot`). `lastSyncAt` is ISO 8601.
struct WidgetSnapshot: Record {
  @Field var toSync: Int = 0
  @Field var lastSyncAt: String? = nil
  /// Why the sync waits: wifi, network, charging, signIn, approval or later. nil when it is not waiting.
  @Field var waiting: String? = nil
}

/// Counts the event names JS is listening to. Expo may call OnStartObserving and OnStopObserving once per event name,
/// so the emitter detaches only when the count returns to 0.
private final class ObserverCount {
  private let lock = NSLock()
  private var count = 0

  /// Returns true when this is the first observer.
  func increment() -> Bool {
    lock.lock()
    defer { lock.unlock() }
    count += 1
    return count == 1
  }

  /// Returns true when the last observer left.
  func decrement() -> Bool {
    lock.lock()
    defer { lock.unlock() }
    guard count > 0 else { return false }
    count -= 1
    return count == 0
  }

  func reset() {
    lock.lock()
    count = 0
    lock.unlock()
  }
}

/// The JS-to-native surface of locked sync (C1). Every function only forwards to the file that owns it.
public final class LockedSyncModule: Module {
  private let observers = ObserverCount()

  public func definition() -> ModuleDefinition {
    Name("LockedSync")

    Events("window", "action", "thermal")

    OnStartObserving {
      if self.observers.increment() {
        SyncEvents.setEmit { [weak self] name, body in self?.sendEvent(name, body) }
      }
    }
    OnStopObserving {
      if self.observers.decrement() { SyncEvents.setEmit(nil) }
    }
    OnDestroy {
      self.observers.reset()
      SyncEvents.setEmit(nil)
    }

    AsyncFunction("begin") { (card: CardPayload) -> Bool in
      await ContinuedTask.begin(card)
    }
    Function("arm") { (card: CardPayload?) in ContinuedTask.arm(card) }
    Function("update") { (card: CardPayload) in ContinuedTask.update(card) }
    Function("end") { (card: CardPayload?, lingerMs: Int) in ContinuedTask.end(card, lingerMs: lingerMs) }

    // Android only: a WorkManager window. A no-op on iOS.
    Function("schedule") { (_: String, _: Int) in }

    Function("writeWidget") { (snapshot: WidgetSnapshot) in WidgetWriter.write(snapshot) }

    AsyncFunction("cardAllowed") { () -> Bool in await CardSettings.allowed() }
    Function("openCardSettings") { () in CardSettings.open() }
    Function("isHot") { () -> Bool in Thermal.isHot() }
    Function("continuedSupported") { () -> Bool in ContinuedTask.continuedSupported() }
  }
}
