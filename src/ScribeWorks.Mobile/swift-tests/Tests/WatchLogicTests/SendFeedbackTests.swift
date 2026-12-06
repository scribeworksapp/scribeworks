import XCTest

@testable import WatchLogic

final class SendFeedbackTests: XCTestCase {
  private func state(_ phase: String, id: String = "a", count: Int = 2) -> WatchState {
    WatchState(phase: phase, recordingId: id, elapsedMs: 1000, sentAtMs: 5000, bookmarkCount: count)
  }
  private let bookmark = PendingSend(kind: .bookmark, recordingId: "a", bookmarkCount: 2)
  private let stop = PendingSend(kind: .stop, recordingId: "a", bookmarkCount: 2)

  func testSentShowsNothingAndFailuresShowCouldntReach() {
    XCTAssertNil(SendFeedback.notice(after: .sent))
    XCTAssertEqual(SendFeedback.notice(after: .failed), .couldntReach)
    XCTAssertEqual(SendFeedback.notice(after: .notConnected), .couldntReach)
  }

  func testBookmarkAddedOnlyWhenCountRises() {
    XCTAssertEqual(
      SendFeedback.step(pending: bookmark, state: state("recording", count: 3)),
      FeedbackStep(notice: .bookmarkAdded(3), pending: nil))
  }

  func testBookmarkIgnoredByPhoneShowsNothing() {
    // Same count: the phone ignored it (stale, duplicate). No false success; keep waiting for the 3 s drop.
    XCTAssertEqual(
      SendFeedback.step(pending: bookmark, state: state("recording", count: 2)),
      FeedbackStep(notice: nil, pending: bookmark))
  }

  func testBookmarkCountOfAnotherRecordingIsNotSuccess() {
    XCTAssertEqual(
      SendFeedback.step(pending: bookmark, state: state("recording", id: "b", count: 9)),
      FeedbackStep(notice: nil, pending: nil))
  }

  func testSavedOnlyWhenIdleArrivesAfterStop() {
    XCTAssertEqual(
      SendFeedback.step(pending: stop, state: state("idle", id: "", count: 0)),
      FeedbackStep(notice: .saved, pending: nil))
    XCTAssertEqual(
      SendFeedback.step(pending: stop, state: state("recording")),
      FeedbackStep(notice: nil, pending: stop))
  }

  func testIdleAfterBookmarkShowsNothing() {
    XCTAssertEqual(
      SendFeedback.step(pending: bookmark, state: state("idle", id: "", count: 0)),
      FeedbackStep(notice: nil, pending: nil))
  }

  func testNoPendingShowsNothing() {
    XCTAssertEqual(
      SendFeedback.step(pending: nil, state: state("idle", id: "", count: 0)),
      FeedbackStep(notice: nil, pending: nil))
  }

  func testClockBehindSentAtNeverShowsLessThanElapsed() {
    XCTAssertEqual(SendFeedback.displayElapsedMs(elapsedMs: 60_000, sentAtMs: 10_000, nowMs: 4_000), 60_000)
    XCTAssertEqual(SendFeedback.displayElapsedMs(elapsedMs: 60_000, sentAtMs: 10_000, nowMs: 12_000), 62_000)
  }

  func testTimerStartForFutureSentAtCountsFromNow() {
    // Display at now = now - start = elapsed, not less.
    let start = SendFeedback.timerStartMs(elapsedMs: 60_000, sentAtMs: 10_000, nowMs: 4_000)
    XCTAssertEqual(4_000 - start, 60_000)
    let normal = SendFeedback.timerStartMs(elapsedMs: 60_000, sentAtMs: 10_000, nowMs: 12_000)
    XCTAssertEqual(12_000 - normal, 62_000)
  }
}
