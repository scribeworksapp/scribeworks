import XCTest

@testable import WatchLogic

/// Each test names one rule of C1 and the line of `LiveCopyClock.swift`, `LiveCopyLoudness` or `LiveCopyStopFlow` that
/// breaks it:
/// - testALateFirstSampleIsFilledWithZeros: the `behind > 0` branch of `place`
/// - testAClockThatIsOffForThreeHoursIsNotDriftWhenBothFilesAgree: `drifted` compares the two files, not the wall clock
/// - testAPauseAddsNothingAndTheGapAfterItIsFilled: `recordedBeforeMs += ...` in `pause`
/// - testTwentyQuickPausesThatLoseTheTailKeepTheCopyOnPosition and ...ThatKeepTooMuch...: the zeros and the `dropRemaining`
///   of `place` at the first sample of each stretch
/// - testAPauseBeforeTheFirstSampleKeepsTheRecordedTime: `pause` counts a stretch that had no sample
/// - testABufferOutsideAStretchIsDropped: the `guard let start = stretchStart` in `place`
/// - testAPauseWhileTheMicrophoneIsStillStarting... and testASlowMicrophoneClock...: the gap against `lastEndMs` in `place`
/// - testReadyMsOnlyGrowsInStepsOf30Seconds: `readyMs` and `newReadyMs`
/// - testDriftIsMoreThan500Ms: the limit
/// - the loudness tests: the `inARow` counter and the thresholds of `closeWindow`
/// - the stop flow tests: `halt`, `settle`; the hold tests: `LiveCopyStopHold`; the policy tests: `LiveCopyQueuePolicy`
///   (the `isCurrent` number, `retire` before our own stop, `waiting`, `restartsUsed`, `broken`)
final class LiveCopyClockTests: XCTestCase {
  private let bufferSamples = 1_600

  private func feed(_ clock: inout LiveCopyClock, samples: Int, at firstSampleAt: TimeInterval = 0) {
    _ = clock.place(sampleCount: samples, firstSampleAt: firstSampleAt)
  }

  func testALateFirstSampleIsFilledWithZeros() {
    var clock = LiveCopyClock()
    clock.segmentBegan(runningAt: 100)
    let placement = clock.place(sampleCount: bufferSamples, firstSampleAt: 100.25)
    XCTAssertEqual(placement, LiveCopyClock.Placement(zeros: 4_000, skip: 0))
    XCTAssertEqual(clock.durationMs, 350)
    XCTAssertEqual(clock.place(sampleCount: bufferSamples, firstSampleAt: 100.35).zeros, 0)
    XCTAssertEqual(clock.durationMs, 450)
  }

  func testSamplesTakenBeforeTheRecorderRanAreDroppedNotFilled() {
    var clock = LiveCopyClock()
    clock.segmentBegan(runningAt: 100)
    XCTAssertEqual(
      clock.place(sampleCount: bufferSamples, firstSampleAt: 99.9), LiveCopyClock.Placement(zeros: 0, skip: 1_600))
    XCTAssertEqual(clock.place(sampleCount: bufferSamples, firstSampleAt: 100.0).zeros, 0)
    XCTAssertEqual(clock.durationMs, 100)
  }

  func testABufferOutsideAStretchIsDropped() {
    var clock = LiveCopyClock()
    XCTAssertEqual(clock.place(sampleCount: bufferSamples, firstSampleAt: 50).skip, bufferSamples)
    clock.segmentBegan(runningAt: 60)
    feed(&clock, samples: bufferSamples, at: 60)
    clock.pause(at: 61)
    let late = clock.place(sampleCount: bufferSamples, firstSampleAt: 61.05)
    XCTAssertEqual(late, LiveCopyClock.Placement(zeros: 0, skip: bufferSamples))
    XCTAssertEqual(clock.durationMs, 100)
  }

  func testAClockThatIsOffForThreeHoursIsNotDriftWhenBothFilesAgree() {
    var clock = LiveCopyClock()
    clock.segmentBegan(runningAt: 0)
    let threeHoursMs = 10_800_000
    let micMs = threeHoursMs + threeHoursMs / 10_000
    feed(&clock, samples: micMs * LiveCopyClock.samplesPerMs)
    XCTAssertEqual(clock.durationMs, micMs)
    XCTAssertFalse(LiveCopyClock.drifted(copyMs: clock.durationMs, fileMs: micMs))
    XCTAssertTrue(
      LiveCopyClock.drifted(copyMs: clock.durationMs, fileMs: threeHoursMs),
      "the same copy measured against the wall clock would be thrown away")
  }

  func testAPauseAddsNothingAndTheGapAfterItIsFilled() {
    var clock = LiveCopyClock()
    clock.segmentBegan(runningAt: 10)
    XCTAssertEqual(clock.place(sampleCount: 16_000, firstSampleAt: 10.1).zeros, 1_600)
    // The main recorder ran 1 s, then paused for a long time.
    clock.pause(at: 11)
    let beforeResume = clock.samples
    XCTAssertEqual(clock.samples, beforeResume)
    clock.segmentBegan(runningAt: 500)
    // The main file is at 1000 ms; the copy at 1100 ms is ahead by the 100 ms that the pause cut off: the first
    // buffer is placed at 1000 + 300 ms, so 200 ms of zeros follow the copy.
    let placement = clock.place(sampleCount: bufferSamples, firstSampleAt: 500.3)
    XCTAssertEqual(placement, LiveCopyClock.Placement(zeros: 3_200, skip: 0))
    XCTAssertEqual(clock.durationMs, 1_400)
  }

  /// A stretch of 1 s of the main recording, then a short pause, 20 times. The copy loses `lossMs` of each stretch's
  /// end (behind) or keeps `lossMs` too much (ahead, negative). The first kept sample of each stretch must land at the
  /// recorded position, within 300 ms and in fact exactly, however many pauses came before.
  private func twentyPauses(lossMs: Int) {
    var clock = LiveCopyClock()
    var uptime = 100.0
    var recordedMs = 0
    for stretch in 0..<20 {
      clock.segmentBegan(runningAt: uptime)
      let expectedStartMs = recordedMs + 50
      let placement = clock.place(sampleCount: bufferSamples, firstSampleAt: uptime + 0.05)
      let keptStartMs = clock.durationMs - (bufferSamples - placement.skip) / LiveCopyClock.samplesPerMs
      XCTAssertLessThanOrEqual(abs(keptStartMs - expectedStartMs), 300, "stretch \(stretch)")
      XCTAssertEqual(keptStartMs, expectedStartMs + placement.skip / LiveCopyClock.samplesPerMs, "stretch \(stretch)")
      XCTAssertEqual(clock.durationMs, expectedStartMs + 100, "stretch \(stretch) is exactly on position")
      // The rest of the stretch, from 150 ms to 1000 ms, less or plus what the copy gets wrong at its end.
      _ = clock.place(sampleCount: (850 - lossMs) * LiveCopyClock.samplesPerMs, firstSampleAt: uptime + 0.15)
      clock.pause(at: uptime + 1.0)
      recordedMs += 1_000
      uptime += 1.0 + 0.04
    }
  }

  func testTwentyQuickPausesThatLoseTheTailKeepTheCopyOnPosition() {
    twentyPauses(lossMs: 100)
  }

  func testTwentyQuickPausesThatKeepTooMuchKeepTheCopyOnPosition() {
    twentyPauses(lossMs: -60)
  }

  func testAPauseBeforeTheFirstSampleKeepsTheRecordedTime() {
    var clock = LiveCopyClock()
    clock.segmentBegan(runningAt: 10)
    clock.pause(at: 12.5)
    XCTAssertEqual(clock.samples, 0)
    clock.segmentBegan(runningAt: 20)
    let placement = clock.place(sampleCount: bufferSamples, firstSampleAt: 20)
    XCTAssertEqual(placement.zeros, 2_500 * LiveCopyClock.samplesPerMs)
    XCTAssertEqual(clock.durationMs, 2_600)
  }

  func testAPauseWhileTheMicrophoneIsStillStartingStaysWithin300Ms() {
    var clock = LiveCopyClock()
    clock.segmentBegan(runningAt: 100)
    clock.pause(at: 100.4)
    clock.segmentBegan(runningAt: 101.0)
    _ = clock.place(sampleCount: bufferSamples, firstSampleAt: 101.1)
    // The main file is at 400 ms from the first stretch and 100 ms into the second.
    XCTAssertEqual(clock.durationMs, 600)
  }

  /// The microphone clock is 0.01% slow: a 1 s buffer takes 1.0001 s of the phone's clock. Two stretches of 1.5 hours
  /// with a pause between add up to a second of that difference. It is not filled at the pause: the copy gets only the
  /// time between the main recorder running again and its first sample.
  func testASlowMicrophoneClockOverThreeHoursWithAPauseIsNotDriftAndAddsNoZerosForTheDifference() {
    var clock = LiveCopyClock()
    let buffers = 5_400
    let slowSecond = 1.0001
    clock.segmentBegan(runningAt: 0)
    for index in 0..<buffers {
      _ = clock.place(sampleCount: 16_000, firstSampleAt: Double(index) * slowSecond)
    }
    clock.pause(at: Double(buffers) * slowSecond)
    clock.segmentBegan(runningAt: 6_000)
    let resumed = clock.place(sampleCount: 16_000, firstSampleAt: 6_000.1)
    XCTAssertEqual(resumed.zeros, 1_600, "the 100 ms between running and the first sample, not the 540 ms of the slow clock")
    XCTAssertEqual(resumed.skip, 0)
    for index in 1..<buffers {
      _ = clock.place(sampleCount: 16_000, firstSampleAt: 6_000.1 + Double(index) * slowSecond)
    }
    // The main file holds the same audio, by the same clock: both stretches and the 100 ms before the first sample.
    let mainFileMs = 2 * buffers * 1_000 + 100
    XCTAssertEqual(clock.durationMs, mainFileMs)
    XCTAssertFalse(LiveCopyClock.drifted(copyMs: clock.durationMs, fileMs: mainFileMs))
  }

  func testTheQueueStartedAgainIsBroughtToThePositionAtItsFirstSample() {
    var clock = LiveCopyClock()
    clock.segmentBegan(runningAt: 0)
    feed(&clock, samples: bufferSamples, at: 0)
    clock.realign()
    let placement = clock.place(sampleCount: bufferSamples, firstSampleAt: 0.5)
    XCTAssertEqual(placement.zeros, 500 * LiveCopyClock.samplesPerMs - bufferSamples)
    XCTAssertEqual(clock.durationMs, 600)
  }

  func testAPauseWhileSamplesAreStillToBeDroppedIsMeasuredFromWhereTheCopyIs() {
    var clock = LiveCopyClock()
    clock.segmentBegan(runningAt: 0)
    _ = clock.place(sampleCount: 16_000, firstSampleAt: 0)
    clock.pause(at: 1.0)
    clock.segmentBegan(runningAt: 10)
    // A stale buffer taken 50 ms before the recorder ran again: 800 samples to drop, 400 of them in this buffer.
    XCTAssertEqual(
      clock.place(sampleCount: 400, firstSampleAt: 9.95), LiveCopyClock.Placement(zeros: 0, skip: 400))
    clock.pause(at: 10.0)
    clock.segmentBegan(runningAt: 20)
    // The copy never moved from 1000 ms, which is where the main recording is: nothing to fill.
    XCTAssertEqual(
      clock.place(sampleCount: bufferSamples, firstSampleAt: 20), LiveCopyClock.Placement(zeros: 0, skip: 0))
    XCTAssertEqual(clock.durationMs, 1_100)
  }

  func testReadyMsOnlyGrowsInStepsOf30Seconds() {
    var clock = LiveCopyClock()
    clock.segmentBegan(runningAt: 0)
    XCTAssertEqual(clock.readyMs, 0)
    XCTAssertNil(clock.newReadyMs())
    feed(&clock, samples: 30 * 16_000 - 1)
    XCTAssertEqual(clock.readyMs, 0)
    XCTAssertNil(clock.newReadyMs())
    feed(&clock, samples: 1)
    XCTAssertEqual(clock.readyMs, 30_000)
    XCTAssertEqual(clock.newReadyMs(), 30_000)
    XCTAssertNil(clock.newReadyMs())
    feed(&clock, samples: 29 * 16_000)
    XCTAssertEqual(clock.readyMs, 30_000)
    XCTAssertNil(clock.newReadyMs())
    feed(&clock, samples: 16_000 + 7)
    XCTAssertEqual(clock.newReadyMs(), 60_000)

    var seen = [Int]()
    var steady = LiveCopyClock()
    steady.segmentBegan(runningAt: 0)
    for _ in 0..<400 {
      feed(&steady, samples: 7_919)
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

  // MARK: - Loudness

  func testOneSilencedCaptureInTwoWindowsInARowEndsTheCopy() {
    var window = LiveCopyLoudness()
    window.add(copyDb: -160, mainDb: -30)
    XCTAssertFalse(window.closeWindow(), "one window is not enough")
    window.add(copyDb: -160, mainDb: -25)
    XCTAssertTrue(window.closeWindow(), "the copy is silenced and the main recording is not")

    var other = LiveCopyLoudness()
    other.add(copyDb: -30, mainDb: -160)
    XCTAssertFalse(other.closeWindow())
    other.add(copyDb: -30, mainDb: -160)
    XCTAssertTrue(other.closeWindow(), "the main recording is silenced and the copy is not")
  }

  func testAWindowThatDoesNotDifferStartsTheCountAgain() {
    var window = LiveCopyLoudness()
    window.add(copyDb: -160, mainDb: -30)
    XCTAssertFalse(window.closeWindow())
    window.add(copyDb: -30, mainDb: -30)
    XCTAssertFalse(window.closeWindow())
    window.add(copyDb: -160, mainDb: -30)
    XCTAssertFalse(window.closeWindow(), "the first window after a good one")
    window.add(copyDb: -160, mainDb: -30)
    XCTAssertTrue(window.closeWindow())
  }

  func testBothQuietOrBothSilentOrEitherLoudEnoughIsNotSilence() {
    var window = LiveCopyLoudness()
    for _ in 0..<3 {
      window.add(copyDb: -160, mainDb: -160)
      XCTAssertFalse(window.closeWindow())
    }
    for _ in 0..<3 {
      window.add(copyDb: -70, mainDb: -75)
      XCTAssertFalse(window.closeWindow())
    }
    for _ in 0..<3 {
      window.add(copyDb: -160, mainDb: -60)
      XCTAssertFalse(window.closeWindow(), "-60 is not louder than -60")
    }
    window.add(copyDb: -160, mainDb: -59)
    XCTAssertFalse(window.closeWindow())
    window.add(copyDb: -160, mainDb: -59)
    XCTAssertTrue(window.closeWindow())
  }

  func testAWindowThatNeverSawTheMainLevelHasNoVerdictAndOneLoudBufferIsEnough() {
    var window = LiveCopyLoudness()
    for _ in 0..<3 {
      window.add(copyDb: -160, mainDb: nil)
      XCTAssertFalse(window.closeWindow())
    }
    for _ in 0..<3 {
      window.add(copyDb: -160, mainDb: -20)
      window.add(copyDb: -20, mainDb: -20)
      XCTAssertFalse(window.closeWindow(), "the copy was heard in the window")
    }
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

  // MARK: - The order of Stop

  func testHaltComesOnceAndASecondStopAfterAFailedWriteStillSettles() {
    var flow = LiveCopyStopFlow()
    XCTAssertTrue(flow.halt(at: 10), "first Stop: the queue is stopped now")
    // The write of the pending stop throws: settle is not called.
    XCTAssertNil(flow.outcome)
    XCTAssertFalse(flow.halt(at: 12), "second Stop: nothing to stop again")
    XCTAssertEqual(flow.settle(hadCopy: true, closedInTime: true, copyMs: 60_100, fileMs: 60_000), .finished)
  }

  func testTheSecondCallAnswersOnceAndLaterAnswersAreTheSame() {
    var flow = LiveCopyStopFlow()
    _ = flow.halt(at: 0)
    XCTAssertEqual(flow.settle(hadCopy: true, closedInTime: true, copyMs: 60_000, fileMs: 60_501), .drifted)
    XCTAssertEqual(
      flow.settle(hadCopy: true, closedInTime: true, copyMs: 60_000, fileMs: 60_000), .drifted,
      "a late, better result changes nothing")
  }

  func testAFileThatWasNotClosedOrAnM4aLengthThatWasNotReadInTimeIsDrifted() {
    var notClosed = LiveCopyStopFlow()
    XCTAssertEqual(notClosed.settle(hadCopy: true, closedInTime: false, copyMs: 60_000, fileMs: 60_000), .drifted)
    var noLength = LiveCopyStopFlow()
    XCTAssertEqual(noLength.settle(hadCopy: true, closedInTime: true, copyMs: 60_000, fileMs: nil), .drifted)
    var whole = LiveCopyStopFlow()
    XCTAssertEqual(whole.settle(hadCopy: true, closedInTime: true, copyMs: 60_000, fileMs: 60_500), .finished)
  }

  func testNoCopyToCompareGivesNone() {
    var flow = LiveCopyStopFlow()
    XCTAssertEqual(flow.settle(hadCopy: false, closedInTime: false, copyMs: 0, fileMs: nil), .none)
  }

  func testAKillAfterHaltLeavesANewProcessWithNoAnswerAndNoHold() {
    var killedAfterHalt = LiveCopyStopFlow()
    XCTAssertTrue(killedAfterHalt.halt(at: 10))
    // The process dies here; the next one starts a flow and a hold of its own.
    XCTAssertNil(LiveCopyStopFlow().outcome)
    XCTAssertFalse(LiveCopyStopHold().holds("a"))
  }

  // MARK: - The hold on the pending stop

  func testTheHoldIsLiftedAfterTheCopyEndedAndBeforeOnStopped() {
    let withEnd = LiveCopyStopOrder.steps(copyEnded: true)
    XCTAssertEqual(withEnd, [.liveAudioEnded, .liftHold, .stopped, .status])
    let lift = withEnd.firstIndex(of: .liftHold)!
    XCTAssertLessThan(withEnd.firstIndex(of: .liveAudioEnded)!, lift)
    XCTAssertLessThan(lift, withEnd.firstIndex(of: .stopped)!, "JS reads the list when it gets onStopped")
    XCTAssertEqual(LiveCopyStopOrder.steps(copyEnded: false), [.liftHold, .stopped, .status])
  }

  func testAStopIsHeldUntilItIsLiftedAndOnlyThatOne() {
    var hold = LiveCopyStopHold()
    XCTAssertFalse(hold.holds("a"), "before Stop")
    hold.hold("a")
    XCTAssertTrue(hold.holds("a"))
    XCTAssertFalse(hold.holds("b"))
    hold.lift("a")
    XCTAssertFalse(hold.holds("a"))
  }

  func testLiftingNothingChangesNothingAndASecondStopHoldsAgain() {
    var hold = LiveCopyStopHold()
    hold.lift("a")
    hold.hold("a")
    hold.lift("a")
    hold.lift("a")
    XCTAssertFalse(hold.holds("a"), "the write failed and Stop lifted it")
    hold.hold("a")
    XCTAssertTrue(hold.holds("a"), "the second Stop")
  }

  func testAHoldHasNoTimeLimit() {
    // The old rule let go 2 s after halt, in the middle of a long write. There is no clock in the hold at all.
    var hold = LiveCopyStopHold()
    hold.hold("a")
    XCTAssertTrue(hold.holds("a"))
    XCTAssertTrue(hold.holds("a"))
  }

  // MARK: - Which queue, and when to make a new one

  func testABufferFromAnOlderQueueIsIgnoredEvenWithTheSameAddress() {
    var policy = LiveCopyQueuePolicy()
    let first = policy.newQueue()
    policy.retire()
    let second = policy.newQueue()
    XCTAssertNotEqual(first, second)
    XCTAssertTrue(policy.isCurrent(second))
    XCTAssertFalse(policy.isCurrent(first))
    XCTAssertEqual(
      policy.trouble(queue: first, paused: false, closing: false, rememberWhenPaused: true), .ignore)
    XCTAssertFalse(policy.waiting)
  }

  func testBuffersHandedBackByOurOwnStopStartNothing() {
    var policy = LiveCopyQueuePolicy()
    let queue = policy.newQueue()
    policy.retire()
    XCTAssertEqual(
      policy.trouble(queue: queue, paused: false, closing: false, rememberWhenPaused: true), .ignore)
    XCTAssertFalse(policy.waiting)
    var closing = LiveCopyQueuePolicy()
    let live = closing.newQueue()
    XCTAssertEqual(closing.trouble(queue: live, paused: false, closing: true, rememberWhenPaused: true), .ignore)
  }

  func testOneRestartWaitsAtATimeAndItIsDueOnce() {
    var policy = LiveCopyQueuePolicy()
    let queue = policy.newQueue()
    XCTAssertEqual(
      policy.trouble(queue: queue, paused: false, closing: false, rememberWhenPaused: true), .restartAfterDelay)
    XCTAssertEqual(
      policy.trouble(queue: queue, paused: false, closing: false, rememberWhenPaused: false), .ignore,
      "a refused buffer and a stop together post one restart")
    XCTAssertTrue(policy.restartDue(queue: queue, paused: false, closing: false))
    XCTAssertEqual(policy.restartsUsed, 1)
  }

  func testOneRestartInTotalUntilTheNewQueueHandsBackAGoodBuffer() {
    var policy = LiveCopyQueuePolicy()
    var queue = policy.newQueue()
    XCTAssertEqual(
      policy.trouble(queue: queue, paused: false, closing: false, rememberWhenPaused: true), .restartAfterDelay)
    XCTAssertTrue(policy.restartDue(queue: queue, paused: false, closing: false))
    policy.retire()
    queue = policy.newQueue()
    XCTAssertEqual(
      policy.trouble(queue: queue, paused: false, closing: false, rememberWhenPaused: true), .end,
      "the new queue's first buffer is refused: the copy ends as failed, no storm")
    policy.healthy(queue: queue)
    XCTAssertEqual(
      policy.trouble(queue: queue, paused: false, closing: false, rememberWhenPaused: true), .restartAfterDelay,
      "a queue that worked gets its restart again")
  }

  func testAQueueThatBrokeWhilePausedIsRememberedAndResumeMakesANewOne() {
    var policy = LiveCopyQueuePolicy()
    let queue = policy.newQueue()
    XCTAssertEqual(
      policy.trouble(queue: queue, paused: true, closing: false, rememberWhenPaused: false), .ignore)
    XCTAssertFalse(policy.broken, "pausing makes a queue report that it is not running")
    XCTAssertEqual(policy.resumeNeeds(), .keep)
    XCTAssertEqual(
      policy.trouble(queue: queue, paused: true, closing: false, rememberWhenPaused: true), .ignore)
    XCTAssertTrue(policy.broken, "a refused buffer is a sign")
    XCTAssertEqual(policy.resumeNeeds(), .rebuild)
    policy.retire()
    let next = policy.newQueue()
    XCTAssertFalse(policy.broken)
    policy.markBroken()
    XCTAssertEqual(policy.resumeNeeds(), .end, "the one restart is used until a good buffer")
    policy.healthy(queue: next)
    XCTAssertFalse(policy.broken)
    XCTAssertEqual(policy.resumeNeeds(), .keep)
  }

  func testARestartThatIsDueWhilePausedOrClosingMakesNothingAndPausedRemembersIt() {
    var paused = LiveCopyQueuePolicy()
    let queue = paused.newQueue()
    _ = paused.trouble(queue: queue, paused: false, closing: false, rememberWhenPaused: true)
    XCTAssertFalse(paused.restartDue(queue: queue, paused: true, closing: false))
    XCTAssertTrue(paused.broken)
    XCTAssertFalse(paused.waiting)
    XCTAssertEqual(paused.restartsUsed, 0)

    var closing = LiveCopyQueuePolicy()
    let other = closing.newQueue()
    _ = closing.trouble(queue: other, paused: false, closing: false, rememberWhenPaused: true)
    XCTAssertFalse(closing.restartDue(queue: other, paused: false, closing: true))

    var replaced = LiveCopyQueuePolicy()
    let old = replaced.newQueue()
    _ = replaced.trouble(queue: old, paused: false, closing: false, rememberWhenPaused: true)
    replaced.retire()
    _ = replaced.newQueue()
    XCTAssertFalse(replaced.restartDue(queue: old, paused: false, closing: false), "the queue it was for is gone")
  }
}
