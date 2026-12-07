import XCTest

@testable import WatchLogic

final class SendFeedbackTests: XCTestCase {
  private func watch(_ phase: String, id: String = "a", count: Int = 2) -> WatchState {
    WatchState(phase: phase, recordingId: id, elapsedMs: 1000, sentAtMs: 5000, bookmarkCount: count)
  }
  private let idle = WatchState(phase: "idle", recordingId: "", elapsedMs: 0, sentAtMs: 0, bookmarkCount: 0)

  private func run(_ events: [FeedbackEvent], from start: FeedbackState = FeedbackState()) -> FeedbackState {
    events.reduce(start) { SendFeedback.reduce($0, $1).0 }
  }
  private func tap(_ id: Int, _ command: String, _ rec: String = "a", count: Int = 2) -> FeedbackEvent {
    .tap(id: id, command: command, recordingId: rec, bookmarkCount: count)
  }

  func testSentReplyShowsNothing() {
    let s = run([tap(1, "bookmark"), .reply(id: 1, outcome: .sent)])
    XCTAssertNil(s.notice)
    XCTAssertEqual(s.pending.count, 1)
  }

  func testFailureShowsCouldntReachAndDropsOwnEntry() {
    for outcome in [SendResult.failed, .notConnected] {
      let s = run([tap(1, "bookmark"), .reply(id: 1, outcome: outcome)])
      XCTAssertEqual(s.notice, .couldntReach)
      XCTAssertTrue(s.pending.isEmpty)
    }
  }

  func testBookmarkAddedOnlyWhenCountRises() {
    let s = run([tap(1, "bookmark"), .phoneState(watch("recording", count: 3), nowMs: 6000)])
    XCTAssertEqual(s.notice, .bookmarkAdded(3))
    XCTAssertTrue(s.pending.isEmpty)
  }

  func testBookmarkIgnoredByPhoneShowsNothing() {
    let s = run([tap(1, "bookmark"), .phoneState(watch("recording", count: 2), nowMs: 6000)])
    XCTAssertNil(s.notice)
    XCTAssertEqual(s.pending.count, 1)
  }

  func testBookmarkCountOfAnotherRecordingIsNotSuccess() {
    let s = run([tap(1, "bookmark"), .phoneState(watch("recording", id: "b", count: 9), nowMs: 6000)])
    XCTAssertNil(s.notice)
    XCTAssertTrue(s.pending.isEmpty)
  }

  func testSavedOnlyWhenIdleArrivesAfterStop() {
    var s = run([tap(1, "stop"), .phoneState(watch("recording"), nowMs: 6000)])
    XCTAssertNil(s.notice)
    XCTAssertEqual(s.pending.count, 1)
    s = run([.phoneState(idle, nowMs: 7000)], from: s)
    XCTAssertEqual(s.notice, .saved)
    XCTAssertTrue(s.pending.isEmpty)
  }

  func testIdleAfterBookmarkShowsNothing() {
    let s = run([tap(1, "bookmark"), .phoneState(idle, nowMs: 6000)])
    XCTAssertNil(s.notice)
    XCTAssertTrue(s.pending.isEmpty)
  }

  func testIdleWithNothingPendingShowsNothing() {
    XCTAssertNil(run([.phoneState(idle, nowMs: 6000)]).notice)
  }

  // Finding 1: a late failure of the first send with a second pending keeps the second.
  func testLateFailureOfFirstSendKeepsSecondPending() {
    let s = run([tap(1, "bookmark"), tap(2, "stop"), .reply(id: 1, outcome: .failed)])
    XCTAssertEqual(s.notice, .couldntReach)
    XCTAssertNil(s.pending[1])
    XCTAssertEqual(s.pending[2]?.kind, .stop)
  }

  // Finding 1: a pause after a bookmark does not lose the bookmark's feedback.
  func testBookmarkThenPauseStillShowsBookmarkAdded() {
    let s = run([
      tap(1, "bookmark"), tap(2, "pause"), .reply(id: 2, outcome: .sent),
      .phoneState(watch("paused", count: 3), nowMs: 6000),
    ])
    XCTAssertEqual(s.notice, .bookmarkAdded(3))
  }

  // Finding 1: a timeout for one id leaves the other.
  func testTimeoutForOneIdLeavesTheOther() {
    let s = run([tap(1, "bookmark"), tap(2, "stop"), .timeout(id: 1)])
    XCTAssertNil(s.pending[1])
    XCTAssertEqual(s.pending[2]?.kind, .stop)
    XCTAssertNil(s.notice)
  }

  // Finding 2: stop of A, B replaces A, then idle: no "Saved".
  func testStopOfAThenBThenIdleShowsNoSaved() {
    let s = run([
      tap(1, "stop", "a"), .phoneState(watch("recording", id: "b"), nowMs: 6000),
      .phoneState(idle, nowMs: 7000),
    ])
    XCTAssertNil(s.notice)
    XCTAssertTrue(s.pending.isEmpty)
  }

  func testSavedWinsOverBookmarkAddedWhenBothResolve() {
    let s = run([tap(1, "bookmark"), tap(2, "stop"), .phoneState(idle, nowMs: 6000)])
    XCTAssertEqual(s.notice, .saved)
  }

  // Finding 1 (stop id): confirming after the recording changed sends A's id.
  func testConfirmAfterRecordingChangedSendsOriginalId() {
    var s = run([.stopConfirmOpened(recordingId: "a"), .phoneState(watch("recording", id: "b"), nowMs: 6000)])
    let (next, effect) = SendFeedback.reduce(s, .stopConfirmed)
    s = next
    XCTAssertEqual(effect, .sendStop(recordingId: "a"))
    XCTAssertNil(s.stopRecordingId)
  }

  // Round 3: a stop confirmed for A after B is current is sent, but not tracked, so B going idle shows no Saved.
  func testStopConfirmedForOldRecordingIsNotTrackedAndShowsNoSaved() {
    var s = run([.phoneState(watch("recording", id: "a"), nowMs: 6000), .stopConfirmOpened(recordingId: "a"),
                 .phoneState(watch("recording", id: "b"), nowMs: 6100)])
    let (next, effect) = SendFeedback.reduce(s, .stopConfirmed)
    s = next
    XCTAssertEqual(effect, .sendStop(recordingId: "a"))
    s = run([tap(1, "stop", "a"), .phoneState(idle, nowMs: 7000)], from: s)
    XCTAssertTrue(s.pending.isEmpty)
    XCTAssertNil(s.notice)
  }

  func testConfirmWithoutOpenSendsNothing() {
    XCTAssertNil(SendFeedback.reduce(FeedbackState(), .stopConfirmed).1)
  }

  func testOldNoticeTimerDoesNotClearNewerNotice() {
    var s = run([tap(1, "bookmark"), .reply(id: 1, outcome: .failed)])
    let first = s.noticeSeq
    s = run([tap(2, "bookmark"), .reply(id: 2, outcome: .failed)], from: s)
    s = run([.noticeExpired(seq: first)], from: s)
    XCTAssertEqual(s.notice, .couldntReach)
    s = run([.noticeExpired(seq: s.noticeSeq)], from: s)
    XCTAssertNil(s.notice)
  }

  // The timer base is fixed when the state arrives, not recomputed later.
  func testTimerBaseIsSetOncePerState() {
    let s = run([.phoneState(watch("recording"), nowMs: 4000)])
    XCTAssertEqual(s.timerStartMs, 4000 - 1000)
    let later = run([.noticeExpired(seq: 0), tap(1, "pause")], from: s)
    XCTAssertEqual(later.timerStartMs, s.timerStartMs)
  }

  func testClockBehindSentAtNeverShowsLessThanElapsed() {
    XCTAssertEqual(SendFeedback.displayElapsedMs(elapsedMs: 60_000, sentAtMs: 10_000, nowMs: 4_000), 60_000)
    XCTAssertEqual(SendFeedback.displayElapsedMs(elapsedMs: 60_000, sentAtMs: 10_000, nowMs: 12_000), 62_000)
  }

  func testTimerStartForFutureSentAtCountsFromNow() {
    let start = SendFeedback.timerStartMs(elapsedMs: 60_000, sentAtMs: 10_000, nowMs: 4_000)
    XCTAssertEqual(4_000 - start, 60_000)
    let normal = SendFeedback.timerStartMs(elapsedMs: 60_000, sentAtMs: 10_000, nowMs: 12_000)
    XCTAssertEqual(12_000 - normal, 62_000)
  }
}
