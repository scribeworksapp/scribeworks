import XCTest

@testable import WatchLogic

/// Each test names one rule of C1. Remove the rule it names from `LiveCopyClock` and that test fails:
/// - testALateFirstSampleIsFilledWithZeros: `zeroSamplesBeforeFirst`
/// - testAClockThatIsOffForThreeHoursIsNotDriftWhenBothFilesAgree: `drifted` compares the two files, not the wall clock
/// - testAPauseAddsNothingAndTheGapAfterItIsFilled: zeros only at the first sample of a stretch
/// - testReadyMsOnlyGrowsInStepsOf30Seconds: `readyMs` and `newReadyMs`
/// - testDriftIsMoreThan500Ms: the limit
/// - the loudness tests: `LiveCopyLoudness.closeWindow`
final class LiveCopyClockTests: XCTestCase {
  func testALateFirstSampleIsFilledWithZeros() {
    var clock = LiveCopyClock()
    clock.segmentBegan(runningAt: 100)
    XCTAssertEqual(clock.zeroSamplesBeforeFirst(at: 100.25), 4_000)
    XCTAssertEqual(clock.durationMs, 250)
    clock.append(samples: 1_600)
    XCTAssertEqual(clock.durationMs, 350)
  }

  func testAFirstSampleBeforeTheRecorderRanGetsNoZerosAndNoneLater() {
    var clock = LiveCopyClock()
    clock.segmentBegan(runningAt: 100)
    XCTAssertEqual(clock.zeroSamplesBeforeFirst(at: 99.9), 0)
    XCTAssertEqual(clock.zeroSamplesBeforeFirst(at: 105), 0)
    XCTAssertEqual(clock.samples, 0)
  }

  func testWithNoStretchBegunThereAreNoZeros() {
    var clock = LiveCopyClock()
    XCTAssertEqual(clock.zeroSamplesBeforeFirst(at: 50), 0)
  }

  func testAClockThatIsOffForThreeHoursIsNotDriftWhenBothFilesAgree() {
    var clock = LiveCopyClock()
    let threeHoursMs = 10_800_000
    let micMs = threeHoursMs + threeHoursMs / 10_000
    clock.append(samples: micMs * LiveCopyClock.samplesPerMs)
    XCTAssertEqual(clock.durationMs, micMs)
    XCTAssertFalse(LiveCopyClock.drifted(copyMs: clock.durationMs, fileMs: micMs))
    XCTAssertTrue(
      LiveCopyClock.drifted(copyMs: clock.durationMs, fileMs: threeHoursMs),
      "the same copy measured against the wall clock would be thrown away")
  }

  func testAPauseAddsNothingAndTheGapAfterItIsFilled() {
    var clock = LiveCopyClock()
    clock.segmentBegan(runningAt: 10)
    XCTAssertEqual(clock.zeroSamplesBeforeFirst(at: 10.1), 1_600)
    clock.append(samples: 16_000)
    let beforePause = clock.samples
    // The pause: the caller does nothing to the clock, however long it lasts.
    XCTAssertEqual(clock.samples, beforePause)
    clock.segmentBegan(runningAt: 500)
    XCTAssertEqual(clock.zeroSamplesBeforeFirst(at: 500.3), 4_800)
    XCTAssertEqual(clock.samples, beforePause + 4_800)
  }

  func testReadyMsOnlyGrowsInStepsOf30Seconds() {
    var clock = LiveCopyClock()
    XCTAssertEqual(clock.readyMs, 0)
    XCTAssertNil(clock.newReadyMs())
    clock.append(samples: 30 * 16_000 - 1)
    XCTAssertEqual(clock.readyMs, 0)
    XCTAssertNil(clock.newReadyMs())
    clock.append(samples: 1)
    XCTAssertEqual(clock.readyMs, 30_000)
    XCTAssertEqual(clock.newReadyMs(), 30_000)
    XCTAssertNil(clock.newReadyMs())
    clock.append(samples: 29 * 16_000)
    XCTAssertEqual(clock.readyMs, 30_000)
    XCTAssertNil(clock.newReadyMs())
    clock.append(samples: 16_000 + 7)
    XCTAssertEqual(clock.newReadyMs(), 60_000)

    var seen = [Int]()
    var steady = LiveCopyClock()
    for _ in 0..<400 {
      steady.append(samples: 7_919)
      seen.append(steady.readyMs)
    }
    XCTAssertEqual(seen, seen.sorted())
    XCTAssertTrue(seen.allSatisfy { $0 % 30_000 == 0 })
  }

  func testDriftIsMoreThan500Ms() {
    XCTAssertTrue(LiveCopyClock.drifted(copyMs: 60_501, fileMs: 60_000))
    XCTAssertFalse(LiveCopyClock.drifted(copyMs: 60_500, fileMs: 60_000))
    XCTAssertTrue(LiveCopyClock.drifted(copyMs: 59_499, fileMs: 60_000))
    XCTAssertFalse(LiveCopyClock.drifted(copyMs: 59_500, fileMs: 60_000))
  }

  func testOneSilencedCaptureEndsTheCopy() {
    var window = LiveCopyLoudness()
    window.add(copyDb: -160, mainDb: -30)
    window.add(copyDb: -160, mainDb: -25)
    XCTAssertTrue(window.closeWindow(), "the copy is silenced and the main recording is not")

    window.add(copyDb: -30, mainDb: -160)
    XCTAssertTrue(window.closeWindow(), "the main recording is silenced and the copy is not")
  }

  func testBothQuietOrBothSilentOrEitherLoudEnoughIsNotSilence() {
    var window = LiveCopyLoudness()
    window.add(copyDb: -160, mainDb: -160)
    XCTAssertFalse(window.closeWindow())
    window.add(copyDb: -70, mainDb: -75)
    XCTAssertFalse(window.closeWindow())
    window.add(copyDb: -160, mainDb: -60)
    XCTAssertFalse(window.closeWindow(), "-60 is not louder than -60")
    window.add(copyDb: -160, mainDb: -59)
    XCTAssertTrue(window.closeWindow())
  }

  func testAWindowThatNeverSawTheMainLevelHasNoVerdictAndOneLoudBufferIsEnough() {
    var window = LiveCopyLoudness()
    window.add(copyDb: -160, mainDb: nil)
    XCTAssertFalse(window.closeWindow())
    window.add(copyDb: -160, mainDb: -20)
    window.add(copyDb: -20, mainDb: -20)
    XCTAssertFalse(window.closeWindow(), "the copy was heard in the window")
  }

  func testAClosedWindowStartsAgain() {
    var window = LiveCopyLoudness()
    window.add(copyDb: -160, mainDb: -20)
    XCTAssertTrue(window.closeWindow())
    XCTAssertFalse(window.closeWindow())
  }

  func testDecibelsOfSamples() {
    let silence = [Int16](repeating: 0, count: 100)
    XCTAssertEqual(silence.withUnsafeBufferPointer { LiveCopyLoudness.decibels(of: $0) }, -160)
    let loud = [Int16](repeating: Int16.max, count: 100)
    XCTAssertEqual(loud.withUnsafeBufferPointer { LiveCopyLoudness.decibels(of: $0) }, 0, accuracy: 0.01)
    let half = [Int16](repeating: 16_384, count: 100)
    XCTAssertEqual(half.withUnsafeBufferPointer { LiveCopyLoudness.decibels(of: $0) }, -6.02, accuracy: 0.01)
    XCTAssertEqual([Int16]().withUnsafeBufferPointer { LiveCopyLoudness.decibels(of: $0) }, -160)
  }
}
