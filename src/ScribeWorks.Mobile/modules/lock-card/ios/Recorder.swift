import AVFoundation
import ExpoModulesCore
import os.log

final class RecorderException: GenericException<String> {
  override var code: String { "ERR_LOCK_CARD_RECORDER" }
  override var reason: String { param }
}

extension Notification.Name {
  /// Posted by the Live Activity buttons (`targets/lock-card/_shared/LockCardIntents.swift`).
  static let scribeWorksLockCardIntent = Notification.Name("ScribeWorksLockCardIntent")
  /// Posted after a recording is saved, in the app or from the card (read by the locked-sync work).
  static let scribeWorksRecordingStopped = Notification.Name("ScribeWorksRecordingStopped")
  /// Posted by the lock-start intents (`targets/lock-card/_shared/LockStartIntents.swift`), which hold the protocol.
  static let scribeWorksLockStart = Notification.Name("ScribeWorksLockStart")
}

/// The one recorder of the app. A singleton, because the card's buttons run in the app process whether or not JS is
/// awake: it observes them itself and never needs the module.
final class LockCardRecorder: NSObject {
  static let shared = LockCardRecorder()

  /// Where events go (the module). Replaced when the JS runtime restarts; set it with `setEmit`, which takes the lock.
  private var emit: ((String, [String: Any?]) -> Void)?
  /// Events and notifications raised while the lock is held; `withLock` delivers them after unlocking, because
  /// an observer or the JS side may call back into the recorder (the lock is not recursive).
  private var pendingEvents: [(String, [String: Any?])] = []
  private var pendingNotifications: [Notification.Name] = []
  /// Set by a phase change under the lock; `withLock` reloads the control once the lock is released.
  private var controlReloadPending = false

  private static let lingerSeconds: TimeInterval = 15 * 60
  /// Not an event for JS: `withLock` lifts the hold on the pending stop when it reaches this one in the queue.
  private static let liftStopHoldMarker = "liftStopHold"

  /// C1 states built under `lock` in the step of the transition, so `sentAtMs` order is transition order; `withLock`
  /// hands them to `WatchPublisher` after unlocking, which drops one older than what it already passed on.
  private var pendingWatchStates: [WatchState] = []
  private var lastWatchSentAtMs = 0

  private let lock = NSLock()
  /// Held for a whole lock-start post (check and act). Always taken before `lock`, never inside it.
  private let lockStartSerial = NSLock()
  private var recorder: AVAudioRecorder?
  private var clock = ElapsedClock()
  private var phase = "idle"
  private var id: String?
  private var fileURL: URL?
  private var startedAtMs = 0
  private var utcOffsetMinutes = 0
  private var activity: RecordingActivity?
  private var startedFrom = StartedFrom.app
  /// The readable copy of this recording, if the switch was on. Its own threads and lock: nothing it does waits on `lock`.
  private var liveCopy: LiveCopy?

  override private init() {
    super.init()
    let center = NotificationCenter.default
    center.addObserver(
      self, selector: #selector(handleCardIntent(_:)), name: .scribeWorksLockCardIntent, object: nil)
    center.addObserver(
      self, selector: #selector(handleLockStart(_:)), name: .scribeWorksLockStart, object: nil)
    center.addObserver(
      self, selector: #selector(handleInterruption(_:)), name: AVAudioSession.interruptionNotification,
      object: nil)
    LockStartStore.markReady()
  }

  func setEmit(_ newEmit: ((String, [String: Any?]) -> Void)?) {
    lock.lock()
    emit = newEmit
    lock.unlock()
  }

  /// Runs `body` under the lock, then delivers what it queued with the lock released.
  private func withLock<T>(_ body: () throws -> T) rethrows -> T {
    lock.lock()
    let result: T
    let events: [(String, [String: Any?])]
    let notes: [Notification.Name]
    let sink: ((String, [String: Any?]) -> Void)?
    let watchStates: [WatchState]
    let reloadControl: Bool
    do {
      defer { lock.unlock() }
      result = try body()
      events = pendingEvents
      notes = pendingNotifications
      sink = emit
      reloadControl = controlReloadPending
      controlReloadPending = false
      pendingEvents = []
      watchStates = pendingWatchStates
      pendingNotifications = []
      pendingWatchStates = []
    }
    if reloadControl { LockStartStore.reloadControl() }
    for (name, payload) in events {
      if name == Self.liftStopHoldMarker {
        if let held = payload["id"] as? String { LiveCopyHost.shared.liftStop(id: held) }
      } else {
        sink?(name, payload)
      }
    }
    for state in watchStates { WatchPublisher.shared.publish(state) }
    for note in notes { NotificationCenter.default.post(name: note, object: nil) }
    return result
  }

  /// Called under `lock`. An `onStatus` also queues the watch state (C1), with a strictly increasing `sentAtMs`
  /// (`max(now, last + 1)`; a new process starts later on the clock, so it keeps rising).
  private func queueEvent(_ name: String, _ payload: [String: Any?]) {
    pendingEvents.append((name, payload))
    if name == "onStatus" {
      let wallMs = Int((Date().timeIntervalSince1970 * 1000).rounded())
      lastWatchSentAtMs = max(wallMs, lastWatchSentAtMs + 1)
      pendingWatchStates.append(WatchProtocol.stateFromStatus(payload, sentAtMs: lastWatchSentAtMs))
    }
  }

  private var now: TimeInterval { ProcessInfo.processInfo.systemUptime }

  // MARK: - Commands (C1)

  func start(from: StartedFrom = .app) throws -> [String: Any?] {
    try withLock {
      guard phase == "idle" else { throw RecorderException("Already recording") }

      let session = AVAudioSession.sharedInstance()
      try session.setCategory(.playAndRecord, mode: .default, options: [.defaultToSpeaker, .allowBluetooth])
      try session.setActive(true)

      let newId = UUID().uuidString.lowercased()
      let directory = FileManager.default.urls(for: .documentDirectory, in: .userDomainMask)[0]
        .appendingPathComponent("recordings", isDirectory: true)
      try FileManager.default.createDirectory(at: directory, withIntermediateDirectories: true)
      let url = directory.appendingPathComponent("\(newId).m4a")

      // The AAC encoder on some iOS versions refuses 16 kHz mono at 64 kbps: `prepareToRecord()` returns false with no
      // error (the same settings fail in `AVAudioFile` with '!fmt'). Try 64 kbps first so a phone that accepts it
      // records as before, then 32 kbps (what the voice-profile recorder uses), then the encoder's own default.
      var prepared: AVAudioRecorder?
      for bitRate in [64_000, 32_000, nil] as [Int?] {
        var settings: [String: Any] = [
          AVFormatIDKey: kAudioFormatMPEG4AAC,
          AVSampleRateKey: 16_000,
          AVNumberOfChannelsKey: 1
        ]
        if let bitRate { settings[AVEncoderBitRateKey] = bitRate }
        guard let candidate = try? AVAudioRecorder(url: url, settings: settings), candidate.prepareToRecord() else {
          continue
        }
        prepared = candidate
        break
      }
      guard let newRecorder = prepared else {
        try? session.setActive(false, options: .notifyOthersOnDeactivation)
        throw RecorderException("The microphone could not start")
      }
      newRecorder.isMeteringEnabled = true
      guard newRecorder.record() else {
        try? session.setActive(false, options: .notifyOthersOnDeactivation)
        throw RecorderException("The microphone could not start")
      }
      let recordRunningAt = now

      recorder = newRecorder
      id = newId
      fileURL = url
      startedAtMs = Int((Date().timeIntervalSince1970 * 1000).rounded())
      utcOffsetMinutes = TimeZone.current.secondsFromGMT() / 60
      clock.start(at: now)
      phase = "recording"
      startedFrom = from
      // Returns at once: the copy opens the microphone on its own queue, after this call, holding no lock.
      liveCopy = LiveCopyHost.shared.begin(
        id: newId, startedAtMs: startedAtMs, utcOffsetMinutes: utcOffsetMinutes, startedFrom: from.rawValue,
        recordRunningAt: recordRunningAt,
        mainLevel: { [weak newRecorder] in
          guard let newRecorder, newRecorder.isRecording else { return nil }
          newRecorder.updateMeters()
          return Double(newRecorder.averagePower(forChannel: 0))
        })
      phaseChangedLocked()

      if #available(iOS 17.0, *) {
        let controller = LiveActivityController()
        controller.begin(phase: "recording", elapsedSeconds: 0, bookmarkCount: 0)
        activity = controller
      }
      let status = statusLocked()
      queueEvent("onStatus", status)
      return status
    }
  }

  /// `expectedRecordingId` comes from a watch command: it applies only to the running recording, checked here under
  /// the lock in the step that applies the action. The module's calls and the card's buttons pass none.
  func pause(expectedRecordingId: String? = nil) throws {
    try withLock {
      guard WatchCommandGate.matches(expected: expectedRecordingId, running: self.id) else {
        throw RecorderException("Not the running recording")
      }
      guard phase == "recording" else { throw RecorderException("Not recording") }
      pauseLocked()
    }
  }

  func resume(expectedRecordingId: String? = nil) throws {
    try withLock {
      guard WatchCommandGate.matches(expected: expectedRecordingId, running: self.id) else {
        throw RecorderException("Not the running recording")
      }
      guard phase == "paused", let recorder else { throw RecorderException("Not paused") }
      try AVAudioSession.sharedInstance().setActive(true)
      guard recorder.record() else { throw RecorderException("The microphone could not resume") }
      liveCopy?.resume(recordRunningAt: now)
      clock.resume(at: now)
      phase = "recording"
      phaseChangedLocked()
      publishChange()
    }
  }

  func bookmark(expectedRecordingId: String? = nil) throws {
    try withLock {
      guard WatchCommandGate.matches(expected: expectedRecordingId, running: self.id) else {
        throw RecorderException("Not the running recording")
      }
      guard phase != "idle" else { throw RecorderException("Not recording") }
      guard clock.addBookmark(at: now) else { return }
      publishChange()
    }
  }

  func stop(expectedRecordingId: String? = nil) throws -> PendingStop {
    // The pending stop is hidden from `pendingStops()` from before it is written until the copy's end has been sent and
    // just before `onStopped` (JS reads the list when it gets that), or until this throws: the `defer` lifts it on any way out.
    var heldStopId: String?
    defer {
      if let heldStopId { LiveCopyHost.shared.liftStop(id: heldStopId) }
    }
    return try withLock {
      guard WatchCommandGate.matches(expected: expectedRecordingId, running: self.id) else {
        throw RecorderException("Not the running recording")
      }
      guard phase != "idle", let recorder, let id, let fileURL else {
        throw RecorderException("Not recording")
      }
      let at = now
      // First call of the copy's Stop: returns at once and closes the copy's microphone, so the time of the write
      // below is not recorded and a failed write leaves nothing open. The second call is after the write.
      if liveCopy != nil {
        LiveCopyHost.shared.holdStop(id: id)
        heldStopId = id
      }
      liveCopy?.halt(at: at)
      clock.pause(at: at)
      recorder.stop()
      let durationMs = max(1, clock.elapsedMs(at: at))
      let stop = PendingStop(
        id: id, fileUri: fileURL.absoluteString, durationMs: durationMs, startedAtMs: startedAtMs,
        utcOffsetMinutes: utcOffsetMinutes, bookmarksMs: clock.bookmarksMs,
        startedFrom: startedFrom)
      // Written before anyone is told, so a kill right after loses nothing (C2).
      try PendingStops.shared.append(stop)

      // Second call, after the stop is on disk and before `resetLocked` turns the session off: at most 500 ms. The copy
      // stays in `liveCopy` until here, so a second Stop after a failed write still gets this far.
      let finishedCopy = liveCopy
      liveCopy = nil
      let liveEnd = finishedCopy?.settle(mainFileMs: { Self.fileDurationMs(of: fileURL) })
      if let finishedCopy { LiveCopyHost.shared.release(finishedCopy) }

      let bookmarkCount = clock.bookmarksMs.count
      let finishedActivity = activity
      resetLocked()
      // Delivered by withLock after unlocking, in this order.
      for step in LiveCopyStopOrder.steps(copyEnded: liveEnd != nil) {
        switch step {
        case .liveAudioEnded:
          if let liveEnd { queueEvent("onLiveAudioEnded", ["id": id, "reason": liveEnd.rawValue]) }
        case .liftHold: queueEvent(Self.liftStopHoldMarker, ["id": id])
        case .stopped: queueEvent("onStopped", stop.asDictionary)
        case .status: queueEvent("onStatus", statusLocked())
        }
      }
      pendingNotifications.append(.scribeWorksRecordingStopped)
      finishedActivity?.finish(
        elapsedSeconds: Double(durationMs) / 1000, bookmarkCount: bookmarkCount,
        lingerSeconds: Self.lingerSeconds)
      return stop
    }
  }

  func discard() throws {
    try withLock {
      guard phase != "idle", let recorder, let fileURL else { return }
      if let finishedCopy = liveCopy {
        // First, as Stop does with `halt`: the copy's thread reads the main meters no more once the recorder stops.
        // Waits for the queue, at most 500 ms. Gone from the list before idle is reported.
        finishedCopy.discard()
        LiveCopyHost.shared.release(finishedCopy)
        liveCopy = nil
      }
      recorder.stop()
      try? FileManager.default.removeItem(at: fileURL)
      let finishedActivity = activity
      resetLocked()
      queueEvent("onStatus", statusLocked())
      finishedActivity?.endNow()
    }
  }

  func status() -> [String: Any?] {
    withLock { statusLocked() }
  }

  // MARK: - Card buttons and interruptions

  @objc private func handleCardIntent(_ notification: Notification) {
    guard let action = notification.userInfo?["action"] as? String else { return }
    // The card's buttons send no recording id; a watch command sends the one it showed (see `WatchCommandGate`).
    let expected = notification.userInfo?["recordingId"] as? String
    // A button tapped after the recording ended (or a double tap) is not an error: nothing to do.
    switch action {
    case "pause": try? pause(expectedRecordingId: expected)
    case "resume": try? resume(expectedRecordingId: expected)
    case "bookmark": try? bookmark(expectedRecordingId: expected)
    case "stop": _ = try? stop(expectedRecordingId: expected)
    default: break
    }
  }

  /// The lock-start handshake (C3). The protocol, also written at the top of `_shared/LockStartIntents.swift`:
  /// - The intent posts `ScribeWorksLockStart` synchronously, so this observer runs on the posting thread.
  /// - `userInfo["action"]` is `"start"` or `"toggle"`; `userInfo["reply"]` is an `NSMutableDictionary`.
  /// - The observer sets `reply["outcome"]` to one of the nine `LockStartOutcome` raw strings. An empty reply
  ///   (no observer: the pod isn't loaded) means `startFailed`.
  /// - A second post while one is being handled waits on `lockStartSerial`, held for the whole check-and-act, so it
  ///   sees the first one's result.
  @objc private func handleLockStart(_ notification: Notification) {
    guard let reply = notification.userInfo?["reply"] as? NSMutableDictionary else { return }
    let action = notification.userInfo?["action"] as? String
    let outcome = runLockStart(toggle: action == "toggle")
    reply.setObject(outcome.rawValue, forKey: "outcome" as NSString)
  }

  /// One outcome per post. `toggle` stops a running or paused recording; otherwise this starts one after the checks.
  /// The whole check-and-act holds `lockStartSerial`, so two posts in a row run one after the other: the second start
  /// always sees a recording (`alreadyRecording`) and the second toggle always stops (`stopped`). The serial lock is
  /// outside the recorder's `lock` (start/stop/status take that one inside), and nothing under `lock` takes it, so
  /// the order is fixed and can't deadlock.
  private func runLockStart(toggle: Bool) -> LockStartOutcome {
    lockStartSerial.lock()
    defer { lockStartSerial.unlock() }
    if toggle, status()["phase"] as? String != "idle" {
      do {
        _ = try stop()
        LockStartHaptics.stopped()
        return .stopped
      } catch {
        os_log("lock start: stop failed: %{public}@", log: lockStartLog, type: .error, String(describing: error))
        return .startFailed
      }
    }
    if let refusal = LockStartChecks.firstRefusal() { return refusal }
    do {
      _ = try start(from: .lockScreen)
      LockStartHaptics.started()
      return .started
    } catch {
      os_log("lock start: start failed: %{public}@", log: lockStartLog, type: .error, String(describing: error))
      return .startFailed
    }
  }

  /// A call or Siri takes the microphone: pause and show Paused. The person resumes (D14), so `.ended` does nothing.
  @objc private func handleInterruption(_ notification: Notification) {
    guard let raw = notification.userInfo?[AVAudioSessionInterruptionTypeKey] as? UInt,
      AVAudioSession.InterruptionType(rawValue: raw) == .began
    else { return }
    withLock {
      guard phase == "recording" else { return }
      pauseLocked()
    }
  }

  // MARK: - Locked helpers

  private func pauseLocked() {
    recorder?.pause()
    let pausedAt = now
    liveCopy?.pause(at: pausedAt)
    clock.pause(at: pausedAt)
    phase = "paused"
    phaseChangedLocked()
    publishChange()
  }

  /// Mirrors the phase into the App Group for the control and asks `withLock` to reload it after unlocking.
  private func phaseChangedLocked() {
    LockStartStore.writePhase(phase, startedAtMs: phase == "idle" ? 0 : startedAtMs)
    controlReloadPending = true
  }

  private func publishChange() {
    activity?.update(
      phase: phase, elapsedSeconds: clock.elapsedSeconds(at: now),
      bookmarkCount: clock.bookmarksMs.count)
    queueEvent("onStatus", statusLocked())
  }

  private func resetLocked() {
    recorder = nil
    id = nil
    fileURL = nil
    activity = nil
    clock = ElapsedClock()
    phase = "idle"
    startedFrom = .app
    phaseChangedLocked()
    try? AVAudioSession.sharedInstance().setActive(false, options: .notifyOthersOnDeactivation)
  }

  /// The finished m4a's own length, never the clock's.
  private static func fileDurationMs(of url: URL) -> Int? {
    guard let file = try? AVAudioFile(forReading: url) else { return nil }
    let rate = file.processingFormat.sampleRate
    guard rate > 0 else { return nil }
    return Int((Double(file.length) / rate * 1000).rounded())
  }

  private func statusLocked() -> [String: Any?] {
    guard phase != "idle" else {
      return ["phase": "idle", "id": nil, "elapsedMs": 0, "meteringDb": nil, "bookmarkCount": 0]
    }
    var level: Double?
    if phase == "recording", let recorder {
      recorder.updateMeters()
      level = Double(recorder.averagePower(forChannel: 0))
    }
    return [
      "phase": phase,
      "id": id,
      "elapsedMs": clock.elapsedMs(at: now),
      "meteringDb": level,
      "bookmarkCount": clock.bookmarksMs.count
    ]
  }
}
