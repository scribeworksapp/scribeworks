import AVFoundation
import AudioToolbox
import Foundation
import os.log

private let liveCopyLog = OSLog(subsystem: "app.scribeworks.mobile", category: "live-copy")

/// Why a copy stopped early (C1). The recording itself carries on.
enum LiveCopyEnd: String {
  case failed
  case silent
  case drifted
  case noSpace
}

/// The switch (App Group defaults, like `LockStartStore`) and the folders. Off by default.
enum LiveCopyStore {
  static let enabledKey = "liveCopy.enabled"
  static let minFreeToStartBytes: Int64 = 500_000_000
  static let minFreeWhileRecordingBytes: Int64 = 200_000_000

  static var enabled: Bool {
    UserDefaults(suiteName: LockStartStore.groupId)?.bool(forKey: enabledKey) ?? false
  }

  static func setEnabled(_ value: Bool) {
    UserDefaults(suiteName: LockStartStore.groupId)?.set(value, forKey: enabledKey)
  }

  static var documents: URL {
    FileManager.default.urls(for: .documentDirectory, in: .userDomainMask)[0]
  }

  static var liveFolder: URL { documents.appendingPathComponent("live", isDirectory: true) }
  static var recordingsFolder: URL { documents.appendingPathComponent("recordings", isDirectory: true) }

  static func freeBytes() -> Int64? {
    let attributes = try? FileManager.default.attributesOfFileSystem(forPath: documents.path)
    return (attributes?[.systemFreeSize] as? NSNumber)?.int64Value
  }
}

/// Where the copy's events go: straight to the module, with a small lock of its own. The recorder's lock is never
/// involved, so the copy's thread never waits on it.
final class LiveCopySink {
  private let lock = NSLock()
  private var emit: ((String, [String: Any?]) -> Void)?

  func set(_ newEmit: ((String, [String: Any?]) -> Void)?) {
    lock.lock()
    emit = newEmit
    lock.unlock()
  }

  func send(_ name: String, _ payload: [String: Any?]) {
    lock.lock()
    let target = emit
    lock.unlock()
    target?(name, payload)
  }
}

/// The one copy being written, and what the module asks about copies. Its own small lock; nothing here calls the
/// recorder.
final class LiveCopyHost {
  static let shared = LiveCopyHost()

  let sink = LiveCopySink()
  private let lock = NSLock()
  private var current: LiveCopy?
  private var hold = LiveCopyStopHold()

  /// Never throws and never waits: the copy opens the microphone on its own queue. Nil when the switch is off.
  func begin(
    id: String, startedAtMs: Int, utcOffsetMinutes: Int, startedFrom: String, recordRunningAt: TimeInterval,
    mainLevel: @escaping () -> Double?
  ) -> LiveCopy? {
    guard LiveCopyStore.enabled else { return nil }
    let meta = LiveCopyMeta(
      id: id, startedAtMs: startedAtMs, utcOffsetMinutes: utcOffsetMinutes, startedFrom: startedFrom)
    let copy = LiveCopy(meta: meta, recordRunningAt: recordRunningAt, sink: sink, mainLevel: mainLevel)
    lock.lock()
    current = copy
    lock.unlock()
    copy.begin()
    return copy
  }

  func release(_ copy: LiveCopy) {
    lock.lock()
    if current === copy { current = nil }
    lock.unlock()
  }

  private var currentCopy: LiveCopy? {
    lock.lock()
    defer { lock.unlock() }
    return current
  }

  func liveAudio() -> [String: Any?]? {
    currentCopy?.liveAudio
  }

  /// From before the stop is written until the events about it were sent (the recorder lifts it on every way out of
  /// Stop): `pendingStops()` leaves the id out, so JS sees the copy's end before it sees the stop.
  func holdStop(id: String) {
    lock.lock()
    hold.hold(id)
    lock.unlock()
  }

  func liftStop(id: String) {
    lock.lock()
    hold.lift(id)
    lock.unlock()
  }

  func holdsBack(id: String) -> Bool {
    lock.lock()
    defer { lock.unlock() }
    return hold.holds(id)
  }

  func copies() -> [[String: Any]] {
    LiveCopyRecovery.finishCleanUp(store: PendingStops.shared)
    // The active id is read again at each delete: a recording that starts in the meantime keeps its files.
    LiveCopyFiles.sweep(in: LiveCopyStore.liveFolder, excludingActive: { self.currentCopy?.id })
    return LiveCopyFiles.list(in: LiveCopyStore.liveFolder, excluding: currentCopy?.id).map {
      ["id": $0.id, "durationMs": $0.durationMs]
    }
  }

  func remove(id: String) {
    guard id != currentCopy?.id else { return }
    LiveCopyFiles.remove(id: id, in: LiveCopyStore.liveFolder)
  }

  func recover(id: String) throws {
    guard id != currentCopy?.id else { return }
    try LiveCopyRecovery.recover(id: id, store: PendingStops.shared)
  }
}

/// Turns a leftover copy into an ordinary pending stop whose file is `<documents>/recordings/<id>.wav`. The order of
/// the steps is `LiveCopyFiles.recoverSteps`.
enum LiveCopyRecovery {
  /// A kill after the move and before the m4a was deleted leaves the m4a for good, because the copy is no longer listed.
  /// Finishes that, and only that.
  static func finishCleanUp(
    store: PendingStops, live: URL = LiveCopyStore.liveFolder, recordings: URL = LiveCopyStore.recordingsFolder
  ) {
    guard let pending = try? store.list().map({ PendingRef(id: $0.id, fileUri: $0.fileUri) }) else { return }
    for id in LiveCopyFiles.strayM4aIds(pending: pending, live: live, recordings: recordings) {
      try? FileManager.default.removeItem(at: recordings.appendingPathComponent("\(id).m4a"))
    }
  }

  static func recover(
    id: String, store: PendingStops, live: URL = LiveCopyStore.liveFolder,
    recordings: URL = LiveCopyStore.recordingsFolder
  ) throws {
    guard LiveCopyFiles.isValidId(id) else { return }
    finishCleanUp(store: store, live: live, recordings: recordings)
    let manager = FileManager.default
    let liveWav = LiveCopyFiles.wavURL(id, in: live)
    let target = recordings.appendingPathComponent("\(id).wav")
    let pending = try store.list().map { PendingRef(id: $0.id, fileUri: $0.fileUri) }
    let liveWavExists = manager.fileExists(atPath: liveWav.path)
    if liveWavExists, let size = (try? manager.attributesOfItem(atPath: liveWav.path)[.size] as? NSNumber)?.intValue,
      size < LiveCopyFiles.dataOffset
    {
      // Too short to be audio: nothing to recover, and nothing to keep in the list.
      LiveCopyFiles.remove(id: id, in: live)
      return
    }
    let steps = LiveCopyFiles.recoverSteps(id: id, liveWavExists: liveWavExists, pending: pending)
    for step in steps {
      switch step {
      case .appendPendingStop:
        // A json that is missing or unreadable doesn't keep the copy from becoming a recording.
        guard
          let meta = LiveCopyFiles.metaOrFallback(
            id: id, in: live, utcOffsetMinutes: TimeZone.current.secondsFromGMT() / 60),
          let size = (try manager.attributesOfItem(atPath: liveWav.path)[.size] as? NSNumber)?.intValue
        else { return }
        try store.append(
          PendingStop(
            id: id, fileUri: target.absoluteString,
            durationMs: max(1, LiveCopyFiles.durationMs(forFileSize: size)), startedAtMs: meta.startedAtMs,
            utcOffsetMinutes: meta.utcOffsetMinutes, bookmarksMs: [],
            startedFrom: StartedFrom(rawValue: meta.startedFrom) ?? .app))
      case .moveWav:
        try LiveCopyFiles.repairHeader(at: liveWav)
        try manager.createDirectory(at: recordings, withIntermediateDirectories: true)
        if manager.fileExists(atPath: target.path) { try manager.removeItem(at: target) }
        try manager.moveItem(at: liveWav, to: target)
        try? manager.removeItem(at: LiveCopyFiles.metaURL(id, in: live))
      case .deleteM4a:
        try? manager.removeItem(at: recordings.appendingPathComponent("\(id).m4a"))
      }
    }
    if steps == [.moveWav] {
      // A kill between the append and the move left the killed recording's m4a, which the pending stop no longer names.
      try? manager.removeItem(at: recordings.appendingPathComponent("\(id).m4a"))
    }
  }
}

/// What a queue's callbacks get as their user data: the copy and the number of that queue. Retained by the copy for as
/// long as the queue exists.
private final class QueueTag {
  let copy: LiveCopy
  let number: Int

  init(copy: LiveCopy, number: Int) {
    self.copy = copy
    self.number = number
  }
}

private let liveCopyInputCallback: AudioQueueInputCallback = { userData, queue, buffer, _, _, _ in
  guard let userData else { return }
  let tag = Unmanaged<QueueTag>.fromOpaque(userData).takeUnretainedValue()
  tag.copy.handleBuffer(number: tag.number, queue: queue, buffer: buffer)
}

private let liveCopyRunningListener: AudioQueuePropertyListenerProc = { userData, queue, _ in
  guard let userData else { return }
  let tag = Unmanaged<QueueTag>.fromOpaque(userData).takeUnretainedValue()
  tag.copy.runningChanged(number: tag.number, queue: queue)
}

/// The main recorder's level, read behind a small lock that Stop closes first: after that the meters of a recorder that
/// is being stopped are not touched, and a read that is running finishes before Stop goes on.
final class MainLevelGate {
  private let lock = NSLock()
  private var closed = false
  private let read: () -> Double?

  init(read: @escaping () -> Double?) {
    self.read = read
  }

  func value() -> Double? {
    lock.lock()
    defer { lock.unlock() }
    return closed ? nil : read()
  }

  func close() {
    lock.lock()
    closed = true
    lock.unlock()
  }
}

/// One readable copy of the recording in progress: an input `AudioQueue` at 16 kHz mono 16-bit appended to
/// `<Documents>/live/<id>.wav` on a serial queue of its own.
///
/// It never changes the audio session, never calls into `LockCardRecorder` and never takes its lock. Every failure ends
/// the copy, never the recording: nothing here throws to the recorder, and the recorder's calls (`pause`, `resume`,
/// `halt`, `settle`, `discard`) take only `stateLock`, which no thread holds while it does anything but flip a flag.
/// `settle` waits at most 500 ms.
///
/// Threads: `control` starts, pauses and disposes the queue; `writer` owns the file, the clock and the loudness;
/// `lengthQueue` reads the m4a's length; AudioQueue's own thread only copies a buffer and re-enqueues it.
final class LiveCopy {
  static let bufferBytes: UInt32 = 3_200
  static let bufferCount = 3
  static let spaceCheckSamples = LiveCopyClock.readyStepMs * LiveCopyClock.samplesPerMs
  static let restartDelay: DispatchTimeInterval = .milliseconds(300)

  let id: String
  private let meta: LiveCopyMeta
  private let sink: LiveCopySink
  private let level: MainLevelGate
  private let folder = LiveCopyStore.liveFolder
  private let control = DispatchQueue(label: "app.scribeworks.live-copy.control")
  private let writer = DispatchQueue(label: "app.scribeworks.live-copy.writer")
  private let lengthQueue = DispatchQueue(label: "app.scribeworks.live-copy.length")

  private let stateLock = NSLock()
  private var opened = false
  private var stopped = false
  private var paused = false
  private var ended = false
  private var publishedReadyMs = 0
  private var publishedDurationMs = 0
  private var flow = LiveCopyStopFlow()
  private var settleClosed = false
  private var settleFileMs: Int?
  private var settleSealed = false
  private var policy = LiveCopyQueuePolicy()
  private var resetObserver: NSObjectProtocol?

  // Only on `control`.
  private var queue: AudioQueueRef?
  private var queueTag: Unmanaged<QueueTag>?

  // Only on `writer`.
  private var clock = LiveCopyClock()
  private var handle: FileHandle?
  private var loudness = LiveCopyLoudness()
  private var windowCount = 0
  private var spaceCount = 0
  private var finished = false

  init(meta: LiveCopyMeta, recordRunningAt: TimeInterval, sink: LiveCopySink, mainLevel: @escaping () -> Double?) {
    self.id = meta.id
    self.meta = meta
    self.sink = sink
    self.level = MainLevelGate(read: mainLevel)
    clock.segmentBegan(runningAt: recordRunningAt)
    // The media services were reset: the queue is gone with them and the copy ends, once. The main recorder is left as
    // it is on main.
    resetObserver = NotificationCenter.default.addObserver(
      forName: AVAudioSession.mediaServicesWereResetNotification, object: nil, queue: nil
    ) { [weak self] _ in self?.finishEarly(.failed) }
  }

  deinit {
    removeResetObserver()
  }

  private func removeResetObserver() {
    stateLock.lock()
    let token = resetObserver
    resetObserver = nil
    stateLock.unlock()
    if let token { NotificationCenter.default.removeObserver(token) }
  }

  private var wavURL: URL { LiveCopyFiles.wavURL(id, in: folder) }

  /// Returns at once; the microphone is opened on the copy's own queue.
  func begin() {
    control.async { self.startOnControl() }
  }

  var liveAudio: [String: Any?]? {
    stateLock.lock()
    defer { stateLock.unlock() }
    guard opened, !ended, !stopped else { return nil }
    return [
      "id": id, "uri": wavURL.absoluteString, "dataOffset": LiveCopyFiles.dataOffset, "readyMs": publishedReadyMs
    ]
  }

  private var isStopped: Bool {
    stateLock.lock()
    defer { stateLock.unlock() }
    return stopped || ended
  }

  private var isPaused: Bool {
    stateLock.lock()
    defer { stateLock.unlock() }
    return paused
  }

  // MARK: - Start

  private func startOnControl() {
    guard !isStopped else { return }
    if let free = LiveCopyStore.freeBytes(), free < LiveCopyStore.minFreeToStartBytes {
      stateLock.lock()
      ended = true
      stateLock.unlock()
      return
    }
    do {
      try openFile()
    } catch {
      os_log("live copy: file: %{public}@", log: liveCopyLog, type: .error, String(describing: error))
      finishEarly(.failed)
      return
    }
    guard !isStopped else {
      discardFiles()
      return
    }
    guard let newQueue = makeQueue() else {
      finishEarly(.failed)
      return
    }
    queue = newQueue
    let status = AudioQueueStart(newQueue, nil)
    guard status == noErr else {
      os_log("live copy: start %d", log: liveCopyLog, type: .error, status)
      disposeQueue()
      finishEarly(.failed)
      return
    }
    if isStopped {
      disposeQueue()
      discardFiles()
    } else if isPaused {
      _ = AudioQueuePause(newQueue)
    }
  }

  private func openFile() throws {
    let manager = FileManager.default
    var directory = folder
    try manager.createDirectory(at: directory, withIntermediateDirectories: true)
    var values = URLResourceValues()
    values.isExcludedFromBackup = true
    try? directory.setResourceValues(values)
    try LiveCopyFiles.writeMeta(meta, in: folder)
    guard manager.createFile(atPath: wavURL.path, contents: LiveCopyFiles.header(dataBytes: 0)) else {
      throw CocoaError(.fileWriteUnknown)
    }
    let fileHandle = try FileHandle(forWritingTo: wavURL)
    _ = try fileHandle.seekToEnd()
    writer.async { self.handle = fileHandle }
    stateLock.lock()
    opened = true
    stateLock.unlock()
  }

  /// On `control`. The new queue has the next number.
  private func makeQueue() -> AudioQueueRef? {
    var format = AudioStreamBasicDescription(
      mSampleRate: 16_000, mFormatID: kAudioFormatLinearPCM,
      mFormatFlags: kAudioFormatFlagIsSignedInteger | kAudioFormatFlagIsPacked, mBytesPerPacket: 2,
      mFramesPerPacket: 1, mBytesPerFrame: 2, mChannelsPerFrame: 1, mBitsPerChannel: 16, mReserved: 0)
    stateLock.lock()
    let number = policy.newQueue()
    stateLock.unlock()
    let tag = Unmanaged.passRetained(QueueTag(copy: self, number: number))
    let userData = tag.toOpaque()
    var created: AudioQueueRef?
    var status = AudioQueueNewInput(&format, liveCopyInputCallback, userData, nil, nil, 0, &created)
    guard status == noErr, let newQueue = created else {
      os_log("live copy: new input %d", log: liveCopyLog, type: .error, status)
      releaseLater(tag)
      return nil
    }
    for _ in 0..<Self.bufferCount {
      var allocated: AudioQueueBufferRef?
      status = AudioQueueAllocateBuffer(newQueue, Self.bufferBytes, &allocated)
      guard status == noErr, let buffer = allocated else {
        os_log("live copy: allocate %d", log: liveCopyLog, type: .error, status)
        AudioQueueDispose(newQueue, true)
        releaseLater(tag)
        return nil
      }
      status = AudioQueueEnqueueBuffer(newQueue, buffer, 0, nil)
      guard status == noErr else {
        os_log("live copy: enqueue %d", log: liveCopyLog, type: .error, status)
        AudioQueueDispose(newQueue, true)
        releaseLater(tag)
        return nil
      }
    }
    status = AudioQueueAddPropertyListener(newQueue, kAudioQueueProperty_IsRunning, liveCopyRunningListener, userData)
    guard status == noErr else {
      os_log("live copy: listener %d", log: liveCopyLog, type: .error, status)
      AudioQueueDispose(newQueue, true)
      releaseLater(tag)
      return nil
    }
    queueTag = tag
    return newQueue
  }

  /// On `control`. The queue is retired first, so the buffers that our own stop hands back start nothing.
  private func disposeQueue() {
    guard let old = queue else { return }
    queue = nil
    stateLock.lock()
    policy.retire()
    stateLock.unlock()
    var status = AudioQueueStop(old, true)
    if status != noErr { os_log("live copy: stop %d", log: liveCopyLog, type: .error, status) }
    status = AudioQueueDispose(old, true)
    if status != noErr { os_log("live copy: dispose %d", log: liveCopyLog, type: .error, status) }
    if let tag = queueTag { releaseLater(tag) }
    queueTag = nil
  }

  /// The callbacks' user data is released a second after the queue was disposed, on `control`, so a callback that came
  /// late can't touch freed memory. It holds only the tag, no microphone and no file; a new recording has its own copy.
  private func releaseLater(_ tag: Unmanaged<QueueTag>) {
    control.asyncAfter(deadline: .now() + .seconds(1)) { tag.release() }
  }

  // MARK: - Buffers (AudioQueue's thread)

  fileprivate func handleBuffer(number: Int, queue: AudioQueueRef, buffer: AudioQueueBufferRef) {
    let arrivedAt = ProcessInfo.processInfo.systemUptime
    let byteCount = Int(buffer.pointee.mAudioDataByteSize)
    let data = byteCount > 0 ? Data(bytes: buffer.pointee.mAudioData, count: byteCount) : Data()
    stateLock.lock()
    let current = policy.isCurrent(number)
    let isPaused = paused
    let closing = stopped || ended
    stateLock.unlock()
    // A buffer from a queue that was retired (our own stop, or an older queue) is not taken again and not written.
    guard current else { return }
    let status = AudioQueueEnqueueBuffer(queue, buffer, 0, nil)
    stateLock.lock()
    var action = LiveCopyQueuePolicy.Action.ignore
    if status == noErr {
      // Only a buffer with sound data shows that the queue works: a stopping queue hands back empty ones.
      if byteCount > 0 { policy.healthy(queue: number) }
    } else {
      action = policy.trouble(queue: number, paused: isPaused, closing: closing, rememberWhenPaused: true)
    }
    stateLock.unlock()
    if status != noErr { os_log("live copy: re-enqueue %d", log: liveCopyLog, type: .error, status) }
    perform(action, queue: number)
    guard !isPaused, !closing, !data.isEmpty else { return }
    writer.async { self.write(data, arrivedAt: arrivedAt) }
  }

  /// Both ways a queue gets into trouble end up here: wait 300 ms (a call or a route change gets its pause first), one
  /// restart waiting at a time, and the copy ends as `failed` when the one restart did not help.
  private func perform(_ action: LiveCopyQueuePolicy.Action, queue number: Int) {
    switch action {
    case .ignore:
      break
    case .restartAfterDelay:
      control.asyncAfter(deadline: .now() + Self.restartDelay) { self.restartDue(queue: number) }
    case .end:
      finishEarly(.failed)
    }
  }

  /// On `writer`.
  private func write(_ data: Data, arrivedAt: TimeInterval) {
    guard !finished, let handle else { return }
    let sampleCount = data.count / 2
    guard sampleCount > 0 else { return }
    let firstSampleAt = arrivedAt - Double(sampleCount) / Double(LiveCopyClock.samplesPerMs * 1000)
    let placement = clock.place(sampleCount: sampleCount, firstSampleAt: firstSampleAt)
    let kept = Data(data.prefix(sampleCount * 2).dropFirst(placement.skip * 2))
    do {
      var remaining = placement.zeros * 2
      while remaining > 0 {
        let chunk = min(remaining, 65_536)
        try handle.write(contentsOf: Data(count: chunk))
        remaining -= chunk
      }
      if !kept.isEmpty { try handle.write(contentsOf: kept) }
    } catch {
      finishEarly(Self.endReason(for: error))
      return
    }
    stateLock.lock()
    publishedDurationMs = clock.durationMs
    stateLock.unlock()
    guard !kept.isEmpty else { return }
    let keptSamples = kept.count / 2

    let copyDb = kept.withUnsafeBytes { raw in
      LiveCopyLoudness.decibels(of: raw.bindMemory(to: Int16.self))
    }
    loudness.add(copyDb: copyDb, mainDb: level.value())
    windowCount += keptSamples
    spaceCount += keptSamples

    if let ready = clock.newReadyMs() {
      stateLock.lock()
      let live = !stopped && !ended
      if live { publishedReadyMs = ready }
      stateLock.unlock()
      if live {
        sink.send(
          "onLiveAudio",
          ["id": id, "uri": wavURL.absoluteString, "dataOffset": LiveCopyFiles.dataOffset, "readyMs": ready])
      }
    }
    if windowCount >= LiveCopyLoudness.windowSamples {
      windowCount = 0
      if loudness.closeWindow() {
        finishEarly(.silent)
        return
      }
    }
    if spaceCount >= Self.spaceCheckSamples {
      spaceCount = 0
      if let free = LiveCopyStore.freeBytes(), free < LiveCopyStore.minFreeWhileRecordingBytes {
        finishEarly(.noSpace)
      }
    }
  }

  private static func endReason(for error: Error) -> LiveCopyEnd {
    let nsError = error as NSError
    if nsError.domain == NSCocoaErrorDomain && nsError.code == NSFileWriteOutOfSpaceError { return .noSpace }
    if nsError.domain == NSPOSIXErrorDomain && nsError.code == Int(ENOSPC) { return .noSpace }
    return .failed
  }

  // MARK: - The queue stops by itself

  fileprivate func runningChanged(number: Int, queue changed: AudioQueueRef) {
    stateLock.lock()
    let current = policy.isCurrent(number) && !stopped && !ended
    let isPaused = paused
    stateLock.unlock()
    guard current, Self.isRunning(changed) == false else { return }
    stateLock.lock()
    let action = policy.trouble(
      queue: number, paused: isPaused, closing: stopped || ended, rememberWhenPaused: false)
    stateLock.unlock()
    perform(action, queue: number)
  }

  private static func isRunning(_ target: AudioQueueRef) -> Bool? {
    var running: UInt32 = 0
    var size = UInt32(MemoryLayout<UInt32>.size)
    guard AudioQueueGetProperty(target, kAudioQueueProperty_IsRunning, &running, &size) == noErr else { return nil }
    return running != 0
  }

  /// On `control`, 300 ms after the trouble.
  private func restartDue(queue number: Int) {
    stateLock.lock()
    let go = policy.restartDue(queue: number, paused: paused, closing: stopped || ended)
    stateLock.unlock()
    if go { rebuildQueue() }
  }

  /// On `control`. A new queue in place of the old one; the gap is filled with zeros at its first sample.
  private func rebuildQueue() {
    disposeQueue()
    writer.async { self.clock.realign() }
    guard let replacement = makeQueue() else {
      finishEarly(.failed)
      return
    }
    queue = replacement
    let status = AudioQueueStart(replacement, nil)
    guard status == noErr else {
      os_log("live copy: restart %d", log: liveCopyLog, type: .error, status)
      disposeQueue()
      finishEarly(.failed)
      return
    }
    if isStopped { disposeQueue() }
  }

  // MARK: - With the recorder

  func pause(at now: TimeInterval) {
    stateLock.lock()
    let live = !stopped && !ended
    if live { paused = true }
    stateLock.unlock()
    guard live else { return }
    writer.async { self.clock.pause(at: now) }
    control.async {
      guard let current = self.queue else { return }
      let status = AudioQueuePause(current)
      if status != noErr {
        // The system may have stopped the queue already (a call): remember it, and resume makes a new one.
        os_log("live copy: pause %d", log: liveCopyLog, type: .error, status)
        self.stateLock.lock()
        self.policy.markBroken()
        self.stateLock.unlock()
      }
    }
  }

  func resume(recordRunningAt: TimeInterval) {
    stateLock.lock()
    let live = !stopped && !ended
    if live { paused = false }
    stateLock.unlock()
    guard live else { return }
    writer.async { self.clock.segmentBegan(runningAt: recordRunningAt) }
    control.async {
      guard !self.isStopped else { return }
      var next = self.resumeNeeds()
      if next == .keep, let current = self.queue {
        let status = AudioQueueStart(current, nil)
        if status != noErr {
          os_log("live copy: resume %d", log: liveCopyLog, type: .error, status)
          self.stateLock.lock()
          self.policy.markBroken()
          self.stateLock.unlock()
          next = self.resumeNeeds()
        }
      }
      switch next {
      case .keep: break
      case .rebuild: self.rebuildQueue()
      case .end: self.finishEarly(.failed)
      }
    }
  }

  private func resumeNeeds() -> LiveCopyQueuePolicy.ResumeAction {
    stateLock.lock()
    defer { stateLock.unlock() }
    return policy.resumeNeeds()
  }

  /// Stop, first call: before the main recorder stops. Returns at once. Stops the queue now, so what comes between here
  /// and the write of the pending stop is not recorded and a failed write leaves no microphone open. Does nothing
  /// the second time (a second Stop after a failed write).
  func halt(at now: TimeInterval) {
    level.close()
    stateLock.lock()
    let first = flow.halt(at: now)
    if first { stopped = true }
    stateLock.unlock()
    guard first else { return }
    removeResetObserver()
    control.async { self.disposeQueue() }
  }

  /// Stop, second call: after the pending stop is written. One deadline of 500 ms for closing the file and for the
  /// m4a's own length (`mainFileMs`, read on another queue). Returns why the copy ended now, or nil: it finished, never
  /// opened, or ended earlier and already said so. A copy that isn't known to be whole is deleted and ends `drifted`;
  /// a result that comes after the deadline changes nothing.
  func settle(mainFileMs: @escaping () -> Int?) -> LiveCopyEnd? {
    halt(at: ProcessInfo.processInfo.systemUptime)
    stateLock.lock()
    let hadCopy = opened && !ended
    stateLock.unlock()
    let group = DispatchGroup()
    if hadCopy {
      group.enter()
      control.async {
        self.writer.async {
          self.closeFile()
          self.stateLock.lock()
          if !self.settleSealed { self.settleClosed = true }
          self.stateLock.unlock()
          group.leave()
        }
      }
      group.enter()
      lengthQueue.async {
        let length = mainFileMs()
        self.stateLock.lock()
        if !self.settleSealed { self.settleFileMs = length }
        self.stateLock.unlock()
        group.leave()
      }
      _ = group.wait(timeout: .now() + .milliseconds(LiveCopyStopFlow.deadlineMs))
    }
    stateLock.lock()
    settleSealed = true
    let outcome = flow.settle(
      hadCopy: hadCopy, closedInTime: settleClosed, copyMs: publishedDurationMs, fileMs: settleFileMs)
    stateLock.unlock()
    guard outcome == .drifted else { return nil }
    discardFiles()
    return .drifted
  }

  /// Stops the queue, waiting at most 500 ms as Stop does, and deletes the files: the copy is out of the list before the
  /// recorder reports idle. Called before the main recorder stops.
  func discard() {
    level.close()
    stateLock.lock()
    stopped = true
    stateLock.unlock()
    removeResetObserver()
    let group = DispatchGroup()
    group.enter()
    control.async {
      self.disposeQueue()
      group.leave()
    }
    _ = group.wait(timeout: .now() + .milliseconds(LiveCopyStopFlow.deadlineMs))
    discardFiles()
  }

  // MARK: - Ending

  /// The copy ends, the recording carries on. Once, and not after a stop: the recorder reports that itself.
  private func finishEarly(_ reason: LiveCopyEnd) {
    stateLock.lock()
    let already = ended || stopped
    if !already { ended = true }
    stateLock.unlock()
    guard !already else { return }
    removeResetObserver()
    control.async { self.disposeQueue() }
    discardFiles()
    sink.send("onLiveAudioEnded", ["id": id, "reason": reason.rawValue])
  }

  /// Deletes the copy's files now, and again once the writer has let go of the file.
  private func discardFiles() {
    LiveCopyFiles.remove(id: id, in: folder)
    writer.async {
      self.closeFile(finalize: false)
      LiveCopyFiles.remove(id: self.id, in: self.folder)
    }
  }

  /// On `writer`. Writes the real sizes into the header and closes the file.
  private func closeFile(finalize: Bool = true) {
    guard !finished else { return }
    finished = true
    guard let open = handle else { return }
    handle = nil
    if finalize {
      try? open.seek(toOffset: 0)
      try? open.write(contentsOf: LiveCopyFiles.header(dataBytes: clock.samples * 2))
    }
    try? open.close()
  }
}
