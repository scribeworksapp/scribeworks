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
  /// How long `pendingStops` leaves the id out when `settle` never comes (a failed write).
  static let holdSeconds = 2.0

  private(set) var haltedAt: TimeInterval?
  private(set) var outcome: Outcome?

  /// True the first time only: then the caller stops the queue.
  mutating func halt(at: TimeInterval) -> Bool {
    guard haltedAt == nil else { return false }
    haltedAt = at
    return true
  }

  /// Between `halt` and the answer, for at most `holdSeconds`. A new process starts with a flow that holds nothing.
  func holdsBack(at now: TimeInterval) -> Bool {
    guard let halted = haltedAt, outcome == nil else { return false }
    return now - halted < Self.holdSeconds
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
