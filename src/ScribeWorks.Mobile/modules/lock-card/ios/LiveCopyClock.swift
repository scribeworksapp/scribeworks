import Foundation

/// Where the readable copy is on the recording's timeline. Pure: the caller passes monotonic readings in seconds
/// (`ProcessInfo.systemUptime`). Sample n is at n / 16 ms. At the start of each stretch of recording, the copy writes zeros
/// for the time between the main recorder running and the copy's first sample; in between it only counts samples, so a
/// slow microphone clock moves the copy and the m4a alike.
struct LiveCopyClock {
  static let samplesPerMs = 16
  static let readyStepMs = 30_000
  static let driftLimitMs = 500

  private(set) var samples = 0
  private var segmentRunningAt: TimeInterval?
  private var announcedReadyMs = 0

  var durationMs: Int { samples / Self.samplesPerMs }

  /// A stretch of recording begins: at the start, after a resume, after the queue was started again. `runningAt` is
  /// when the main recorder was running (the time `record()` returned), or when the last sample ended.
  mutating func segmentBegan(runningAt: TimeInterval) {
    segmentRunningAt = runningAt
  }

  /// The zero samples to write before the first real sample of the stretch, whose first sample was taken at
  /// `firstSampleAt`. Counted as written. 0 for any later call, and when the sample is not later than `runningAt`.
  mutating func zeroSamplesBeforeFirst(at firstSampleAt: TimeInterval) -> Int {
    guard let runningAt = segmentRunningAt else { return 0 }
    segmentRunningAt = nil
    let gapMs = Int(((firstSampleAt - runningAt) * 1000).rounded())
    guard gapMs > 0 else { return 0 }
    let zeros = gapMs * Self.samplesPerMs
    samples += zeros
    return zeros
  }

  mutating func append(samples count: Int) {
    samples += max(0, count)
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

/// The loudness of the copy and of the main recording over one window. When one is at digital silence and the other
/// is louder than -60 dBFS, the system has silenced one of the two captures.
struct LiveCopyLoudness {
  static let silentDb = -100.0
  static let audibleDb = -60.0
  static let floorDb = -160.0

  private var copyMax = LiveCopyLoudness.floorDb
  private var mainMax = LiveCopyLoudness.floorDb
  private var mainSeen = false

  mutating func add(copyDb: Double, mainDb: Double?) {
    copyMax = max(copyMax, copyDb)
    if let mainDb {
      mainMax = max(mainMax, mainDb)
      mainSeen = true
    }
  }

  /// Ends the window: true when exactly one capture was silent and the other audible. Starts a new window.
  mutating func closeWindow() -> Bool {
    defer { self = LiveCopyLoudness() }
    guard mainSeen else { return false }
    let copySilent = copyMax <= Self.silentDb
    let mainSilent = mainMax <= Self.silentDb
    return (copySilent && mainMax > Self.audibleDb) || (mainSilent && copyMax > Self.audibleDb)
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
