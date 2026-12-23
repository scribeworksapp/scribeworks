import Foundation

/// Where the readable copy is on the recording's timeline. Pure: the caller passes monotonic readings in seconds
/// (`ProcessInfo.systemUptime`). Sample n is at n / 16 ms.
///
/// Two kinds of time. In between, the copy only counts samples, so a slow microphone clock moves the copy and the m4a
/// alike. At the first sample of a stretch (the start, after a resume, after the queue was started again) the copy
/// is not lined up with the phone's clock over the whole recording: it compares where the last buffer ended on the
/// recorded timeline with where this one starts, and fills only that difference with zeros, or drops that many
/// samples when it is negative. The recorded timeline is the recorded time of the earlier stretches plus the time since
/// the main recorder was running in this one.
struct LiveCopyClock {
  static let samplesPerMs = 16
  static let readyStepMs = 30_000
  static let driftLimitMs = 500

  /// What to do with one buffer: write `zeros` zero samples, then the buffer without its first `skip` samples.
  struct Placement: Equatable {
    var zeros: Int
    var skip: Int
  }

  private(set) var samples = 0
  private var stretchStart: TimeInterval?
  private var recordedBeforeMs = 0
  private var lastEndMs = 0.0
  private var awaitingFirst = false
  private var dropRemaining = 0
  private var announcedReadyMs = 0

  var durationMs: Int { samples / Self.samplesPerMs }

  /// A stretch of recording begins: at the start and after a resume. `runningAt` is when the main recorder was
  /// running (the time `record()` returned).
  mutating func segmentBegan(runningAt: TimeInterval) {
    stretchStart = runningAt
    awaitingFirst = true
    dropRemaining = 0
  }

  /// The main recorder paused at `at`. The stretch counts even when no sample came in it. Buffers that arrive until the
  /// next `segmentBegan` are dropped.
  mutating func pause(at: TimeInterval) {
    guard let start = stretchStart else { return }
    recordedBeforeMs += max(0, Int(((at - start) * 1000).rounded()))
    // Samples still to be dropped are samples the copy is ahead by: the next gap is measured from there.
    lastEndMs += Double(dropRemaining) / Double(Self.samplesPerMs)
    stretchStart = nil
    awaitingFirst = false
    dropRemaining = 0
  }

  /// The queue was started again: the first sample from now is placed against where the last buffer ended.
  mutating func realign() {
    guard stretchStart != nil else { return }
    awaitingFirst = true
  }

  /// A buffer of `sampleCount` samples whose first sample was taken at `firstSampleAt`. The caller writes what this
  /// says; the real samples that are kept are counted here.
  mutating func place(sampleCount: Int, firstSampleAt: TimeInterval) -> Placement {
    guard let start = stretchStart else { return Placement(zeros: 0, skip: sampleCount) }
    let firstMs = Double(recordedBeforeMs) + (firstSampleAt - start) * 1000
    var zeros = 0
    if awaitingFirst {
      awaitingFirst = false
      let gapMs = Int((firstMs - lastEndMs).rounded())
      if gapMs > 0 {
        zeros = gapMs * Self.samplesPerMs
        samples += zeros
      } else {
        dropRemaining = -gapMs * Self.samplesPerMs
      }
    }
    let skip = min(dropRemaining, sampleCount)
    dropRemaining -= skip
    samples += sampleCount - skip
    lastEndMs = firstMs + Double(sampleCount) / Double(Self.samplesPerMs)
    return Placement(zeros: zeros, skip: skip)
  }

  /// Recorded time up to which the file can be read: whole steps of 30 s, so it only grows.
  var readyMs: Int { durationMs / Self.readyStepMs * Self.readyStepMs }

  /// The new `readyMs` when another 30 s are ready since the last time this returned one.
  mutating func newReadyMs() -> Int? {
    let ready = readyMs
    guard ready > announcedReadyMs else { return nil }
    announcedReadyMs = ready
    return ready
  }

  /// At Stop, against the finished main file's own length (never `durationMs`): more than 500 ms apart is drift.
  static func drifted(copyMs: Int, fileMs: Int) -> Bool {
    abs(copyMs - fileMs) > driftLimitMs
  }
}

/// The loudness of the copy and of the main recording, one window at a time. iOS gives no signal per capture, so the
/// sound is all there is: when one is at digital silence and the other is louder than -60 dBFS in two windows in a
/// row, the system has silenced one of the two captures.
struct LiveCopyLoudness {
  static let silentDb = -100.0
  static let audibleDb = -60.0
  static let floorDb = -160.0
  static let windowSamples = 16_000
  static let windowsInARow = 2

  private var copyMax = LiveCopyLoudness.floorDb
  private var mainMax = LiveCopyLoudness.floorDb
  private var mainSeen = false
  private var inARow = 0

  mutating func add(copyDb: Double, mainDb: Double?) {
    copyMax = max(copyMax, copyDb)
    if let mainDb {
      mainMax = max(mainMax, mainDb)
      mainSeen = true
    }
  }

  /// Ends the window and starts a new one. True once the windows in a row that differ reach two.
  mutating func closeWindow() -> Bool {
    let copySilent = copyMax <= Self.silentDb
    let mainSilent = mainMax <= Self.silentDb
    let differs =
      mainSeen && ((copySilent && mainMax > Self.audibleDb) || (mainSilent && copyMax > Self.audibleDb))
    copyMax = Self.floorDb
    mainMax = Self.floorDb
    mainSeen = false
    inARow = differs ? inARow + 1 : 0
    return inARow >= Self.windowsInARow
  }

  /// Root mean square of 16-bit samples in dBFS; -160 for none or all zeros.
  static func decibels(of samples: UnsafeBufferPointer<Int16>) -> Double {
    guard samples.count > 0 else { return floorDb }
    var sum = 0.0
    for sample in samples {
      let value = Double(sample)
      sum += value * value
    }
    let rms = (sum / Double(samples.count)).squareRoot() / 32768
    guard rms > 0 else { return floorDb }
    return max(floorDb, 20 * log10(rms))
  }
}

/// The order of Stop for the copy, apart from the queue and the files. Stop is two calls, with the write of the pending
/// stop between them:
/// 1. `halt`, before the main recorder stops: returns at once, and the caller stops the queue then, so the time of the
///    write is not recorded and a failed write leaves no microphone open.
/// 2. `settle`, after the pending stop is written: one answer, from what the caller got back within the deadline.
/// A call 1 that comes again (a second Stop after a failed write) does nothing; a call 2 that comes again after it
/// answered gives the same answer, and a result that arrives after the deadline changes nothing.
struct LiveCopyStopFlow {
  enum Outcome: Equatable {
    /// No copy to compare: it never opened, or it ended earlier and said so.
    case none
    case finished
    case drifted
  }

  /// The wait for closing the file and reading the m4a's length, together.
  static let deadlineMs = 500
  private(set) var haltedAt: TimeInterval?
  private(set) var outcome: Outcome?

  /// True the first time only: then the caller stops the queue.
  mutating func halt(at: TimeInterval) -> Bool {
    guard haltedAt == nil else { return false }
    haltedAt = at
    return true
  }

  /// `closedInTime`: the file was closed within the deadline. `fileMs`: the m4a's own length, nil when it was not read
  /// within the deadline or could not be.
  mutating func settle(hadCopy: Bool, closedInTime: Bool, copyMs: Int, fileMs: Int?) -> Outcome {
    if let outcome { return outcome }
    let answer: Outcome
    if !hadCopy {
      answer = .none
    } else if closedInTime, let fileMs, !LiveCopyClock.drifted(copyMs: copyMs, fileMs: fileMs) {
      answer = .finished
    } else {
      answer = .drifted
    }
    outcome = answer
    return answer
  }
}

/// The pending stops that `pendingStops()` leaves out: from before the stop is written until the events about it were
/// sent. No time limit, because the caller lifts it on every way out.
struct LiveCopyStopHold {
  private var ids = Set<String>()

  mutating func hold(_ id: String) {
    ids.insert(id)
  }

  mutating func lift(_ id: String) {
    ids.remove(id)
  }

  func holds(_ id: String) -> Bool {
    ids.contains(id)
  }
}

/// Which queue of the copy is current, and whether and when to make a new one. The queues are numbered and compared by
/// number: the address of a disposed queue can come back for the next one. Held under the copy's small lock, so
/// everything here is a decision and nothing waits.
///
/// - `retire` before the copy stops a queue itself, so the buffers that stop hands back start nothing.
/// - One restart waits at a time. One restart per trouble: a restart whose queue has not handed one good buffer back
///   before the next trouble ends the copy (`healthy` resets the count).
/// - A queue that broke while paused is remembered, and `resumeNeeds` says to make a new one then.
struct LiveCopyQueuePolicy {
  static let maxRestarts = 1

  enum Action: Equatable {
    case ignore
    case restartAfterDelay
    case end
  }

  enum ResumeAction: Equatable {
    case keep
    case rebuild
    case end
  }

  private(set) var number = 0
  private var active = false
  private(set) var broken = false
  private(set) var waiting = false
  private(set) var restartsUsed = 0

  func isCurrent(_ queue: Int) -> Bool {
    active && queue == number
  }

  mutating func newQueue() -> Int {
    number += 1
    active = true
    broken = false
    waiting = false
    return number
  }

  mutating func retire() {
    active = false
    waiting = false
  }

  /// The queue handed back a buffer and took it again: it works.
  mutating func healthy(queue: Int) {
    guard isCurrent(queue) else { return }
    restartsUsed = 0
    broken = false
  }

  mutating func markBroken() {
    broken = true
  }

  /// The queue stopped by itself or refused a buffer. `closing`: the copy is being stopped. While paused the trouble
  /// starts nothing; `rememberWhenPaused` says whether it is a sign that the queue is broken (a refused buffer) or not
  /// (pausing makes a queue report that it is not running).
  mutating func trouble(queue: Int, paused: Bool, closing: Bool, rememberWhenPaused: Bool) -> Action {
    guard isCurrent(queue), !closing else { return .ignore }
    if paused {
      if rememberWhenPaused { broken = true }
      return .ignore
    }
    guard !waiting else { return .ignore }
    guard restartsUsed < Self.maxRestarts else { return .end }
    waiting = true
    return .restartAfterDelay
  }

  /// The 300 ms are over. True: make a new queue now.
  mutating func restartDue(queue: Int, paused: Bool, closing: Bool) -> Bool {
    waiting = false
    guard isCurrent(queue), !closing else { return false }
    if paused {
      broken = true
      return false
    }
    restartsUsed += 1
    return true
  }

  mutating func resumeNeeds() -> ResumeAction {
    guard broken else { return .keep }
    guard restartsUsed < Self.maxRestarts else { return .end }
    restartsUsed += 1
    return .rebuild
  }
}

/// The order in which Stop tells the outside: the copy's end (if it ended now), then the hold on the pending stop is
/// lifted, then `onStopped`, then the status. JS reads `pendingStops()` when it gets `onStopped`, so the stop must be
/// in the list by then, and it must not be before the copy's end was told.
enum LiveCopyStopStep: Equatable {
  case liveAudioEnded
  case liftHold
  case stopped
  case status
}

enum LiveCopyStopOrder {
  static func steps(copyEnded: Bool) -> [LiveCopyStopStep] {
    let told: [LiveCopyStopStep] = copyEnded ? [.liveAudioEnded] : []
    return told + [.liftHold, .stopped, .status]
  }
}
