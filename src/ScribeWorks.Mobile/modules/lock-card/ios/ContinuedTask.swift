import BackgroundTasks
import Foundation
import UIKit

/// The iOS 26+ continued-processing window (D9, D15, D16).
///
/// Threading. Everything below is guarded by `lock`, and the lock is never held while calling out (SyncEvents, a
/// continuation, BGTaskScheduler.submit).
/// - `begin` runs on a Swift-concurrency thread. It records a pending submission with a continuation, submits, and
///   suspends. The continuation is resumed at most once because every resume goes through `takeWaiterLocked`: under
///   the lock it moves the waiter out of the `Pending` entry (leaving nil) and returns it, and the caller resumes it
///   outside the lock only if it got one. Whichever of the launch handler (true), a submit refusal (false), the
///   launch timeout (false) or `end` (false) takes it first wins; the rest get nil and do nothing. `begin` itself
///   never resumes the continuation after handing it to `submit`.
/// - The launch handler runs on a BackgroundTasks queue. A launch with no matching pending submission (a late one
///   after the timeout, or a duplicate) is completed at once with success false, and emits nothing.
/// - The observers (`willResignActive`, stop notification) run on whatever thread posts them and submit
///   synchronously there; nobody awaits them, so the open event is the only signal.
/// - Update, end and the expiration handler can race: each takes the lock, compares the task to the open one, and
///   does nothing if it is no longer the open one, so a task closes once and emits one `closed`.
enum ContinuedTask {
  /// Matches app.json's `app.scribeworks.mobile.sync.*` wildcard.
  private static let prefix = "app.scribeworks.mobile.sync."
  private static let wildcard = prefix + "*"
  /// How long a submitted task may take to launch before `begin` gives up. A one-shot timer, not a poll.
  private static let launchTimeout: TimeInterval = 20

  private final class Pending {
    let identifier: String
    var waiter: CheckedContinuation<Bool, Never>?
    init(identifier: String, waiter: CheckedContinuation<Bool, Never>?) {
      self.identifier = identifier
      self.waiter = waiter
    }
  }

  private static let lock = NSLock()
  /// Highest completedUnitCount reported for the open task, so progress never goes backwards (guarded by `lock`).
  private static var highestUnits: Int64 = 0
  /// The card title the floor belongs to. A different title is a new stage, which starts its own floor (guarded by `lock`).
  private static var floorTitle: String?
  private static var registered = false
  private static var observing = false
  private static var armed: CardPayload?
  private static var latest: CardPayload?
  private static var pending: Pending?
  private static var openTask: BGTask?

  static func continuedSupported() -> Bool {
    if #available(iOS 26.0, *) { return true }
    return false
  }

  // MARK: - Launch

  /// Called from the app delegate subscriber (before launch ends) and again, harmlessly, from the module.
  static func registerAtLaunch() {
    guard #available(iOS 26.0, *) else { return }
    lock.lock()
    let first = !registered
    registered = true
    let installObservers = !observing
    observing = true
    lock.unlock()
    if first {
      BGTaskScheduler.shared.register(forTaskWithIdentifier: wildcard, using: nil) { task in
        guard let task = task as? BGContinuedProcessingTask else { task.setTaskCompleted(success: false); return }
        launched(task)
      }
    }
    if installObservers {
      let center = NotificationCenter.default
      center.addObserver(forName: UIApplication.willResignActiveNotification, object: nil, queue: nil) { _ in
        resignedActive()
      }
      center.addObserver(forName: .scribeWorksRecordingStopped, object: nil, queue: nil) { _ in
        recordingStopped()
      }
    }
  }

  // MARK: - JS surface

  static func begin(_ card: CardPayload) async -> Bool {
    guard #available(iOS 26.0, *) else { return false }
    registerAtLaunch()
    return await withCheckedContinuation { (continuation: CheckedContinuation<Bool, Never>) in
      // `submit` owns the continuation from here: it resumes it itself on every path.
      submit(card, waiter: continuation)
    }
  }

  static func arm(_ card: CardPayload?) {
    lock.lock()
    armed = card
    lock.unlock()
  }

  static func update(_ card: CardPayload) {
    lock.lock()
    latest = card
    let task = openTask
    lock.unlock()
    guard #available(iOS 26.0, *), let task = task as? BGContinuedProcessingTask else { return }
    apply(card, to: task)
  }

  static func end(_ card: CardPayload?, lingerMs: Int) {
    lock.lock()
    armed = nil
    let task = openTask
    openTask = nil
    let cancelled = task == nil ? pending : nil
    if task == nil { pending = nil }
    let cancelledWaiter = cancelled.flatMap { takeWaiterLocked($0) }
    lock.unlock()
    if let task {
      task.expirationHandler = nil
      task.setTaskCompleted(success: true)
      SyncEvents.emit("window", ["state": "closed", "kind": "continued", "reason": "done"])
    } else if let cancelled {
      if #available(iOS 26.0, *) { BGTaskScheduler.shared.cancel(taskRequestWithIdentifier: cancelled.identifier) }
      cancelledWaiter?.resume(returning: false)  // resume site: end (taken under the lock above)
    }
  }

  // MARK: - Submit

  /// Moves the waiter out of the entry. Caller must hold `lock`; resume the result outside it.
  private static func takeWaiterLocked(_ entry: Pending) -> CheckedContinuation<Bool, Never>? {
    let waiter = entry.waiter
    entry.waiter = nil
    return waiter
  }

  /// Submits one task unless one is open or already pending. Returns nil on a refusal. A non-nil `waiter` is always
  /// resumed exactly once by someone: here on the early refusal (it was never stored, so nothing else can resume
  /// it), otherwise by whichever path takes it out of the stored entry.
  @available(iOS 26.0, *)
  @discardableResult
  private static func submit(_ card: CardPayload, waiter: CheckedContinuation<Bool, Never>?) -> Pending? {
    lock.lock()
    if openTask != nil || pending != nil {
      lock.unlock()
      waiter?.resume(returning: false)  // resume site: duplicate begin (never stored in state)
      return nil
    }
    let identifier = prefix + UUID().uuidString
    let entry = Pending(identifier: identifier, waiter: waiter)
    pending = entry
    latest = card
    lock.unlock()

    let request = BGContinuedProcessingTaskRequest(
      identifier: identifier, title: card.title, subtitle: card.text)
    request.strategy = .fail
    do {
      try BGTaskScheduler.shared.submit(request)
    } catch {
      lock.lock()
      if pending === entry { pending = nil }
      let taken = takeWaiterLocked(entry)  // nil if end() already took it
      lock.unlock()
      taken?.resume(returning: false)  // resume site: submit refusal
      return nil
    }
    DispatchQueue.global().asyncAfter(deadline: .now() + launchTimeout) { launchTimedOut(entry) }
    return entry
  }

  /// True when a task is open, pending, or was just submitted: the system card will exist, so ours must go.
  @available(iOS 26.0, *)
  @discardableResult
  private static func submitUnlessActive(_ card: CardPayload) -> Bool {
    lock.lock()
    let active = openTask != nil || pending != nil
    lock.unlock()
    if active { return true }
    return submit(card, waiter: nil) != nil
  }

  // MARK: - Observers

  /// Note: willResignActive also fires for Control Center, Notification Center, an incoming call and the app
  /// switcher, so while armed a system card can appear without the app leaving. Accepted per D16.
  private static func resignedActive() {
    guard #available(iOS 26.0, *) else { return }
    lock.lock()
    let card = armed
    lock.unlock()
    if let card { submitUnlessActive(card) }
  }

  /// Submitted synchronously, on the posting thread (C9): the observer fires after unlock, so submitting is allowed.
  private static func recordingStopped() {
    var submitted = false
    if #available(iOS 26.0, *) {
      submitted = submitUnlessActive(
        CardPayload.generic(title: "Saving…"))
    }
    HeldActivityEnd.resolve(taskSubmitted: submitted)
  }

  // MARK: - Launch handler

  @available(iOS 26.0, *)
  private static func launched(_ task: BGContinuedProcessingTask) {
    lock.lock()
    guard let entry = pending, entry.identifier == task.identifier, openTask == nil else {
      lock.unlock()
      // A late launch (after the timeout) or a duplicate: not wanted.
      task.setTaskCompleted(success: false)
      return
    }
    pending = nil
    openTask = task
    let card = latest
    let waiter = takeWaiterLocked(entry)
    highestUnits = 0
    floorTitle = nil
    lock.unlock()

    task.progress.totalUnitCount = 100
    task.progress.completedUnitCount = 0
    if let card { apply(card, to: task) }
    task.expirationHandler = { expired(task) }
    SyncEvents.emit("window", ["state": "open", "kind": "continued"])
    waiter?.resume(returning: true)  // resume site: launch
  }

  @available(iOS 26.0, *)
  private static func launchTimedOut(_ entry: Pending) {
    lock.lock()
    guard pending === entry else {
      lock.unlock()
      return
    }
    pending = nil
    let waiter = takeWaiterLocked(entry)
    lock.unlock()
    BGTaskScheduler.shared.cancel(taskRequestWithIdentifier: entry.identifier)
    waiter?.resume(returning: false)  // resume site: launch timeout
  }

  @available(iOS 26.0, *)
  private static func expired(_ task: BGContinuedProcessingTask) {
    lock.lock()
    guard openTask === task else {
      lock.unlock()
      return
    }
    openTask = nil
    lock.unlock()
    task.setTaskCompleted(success: false)
    // iOS gives no way to tell a person's stop from the system's expiry, so both report 'expired'; the host
    // treats every close the same (stop the pipeline, sync on open).
    SyncEvents.emit("window", ["state": "closed", "kind": "continued", "reason": "expired"])
  }

  @available(iOS 26.0, *)
  private static func apply(_ card: CardPayload, to task: BGContinuedProcessingTask) {
    task.updateTitle(card.title, subtitle: card.text)
    // Within one stage never report less than before, and keep the last value when the card has no progress, so iOS
    // always sees a set, non-regressing progress on a live task. A new title is a new stage: its floor starts at 0.
    lock.lock()
    if floorTitle != card.title {
      floorTitle = card.title
      highestUnits = 0
    }
    if let progress = card.progress {
      highestUnits = max(highestUnits, Int64((min(max(progress, 0), 1) * 100).rounded()))
    }
    let units = highestUnits
    lock.unlock()
    task.progress.completedUnitCount = units
  }
}

extension CardPayload {
  /// The card used before JS has said anything (a Stop that submitted by itself).
  static func generic(title: String) -> CardPayload {
    let card = CardPayload()
    card.title = title
    return card
  }
}
