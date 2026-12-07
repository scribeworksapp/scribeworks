import XCTest

@testable import WatchLogic

final class WatchTextTests: XCTestCase {
  private func state(_ phase: String) -> WatchState {
    WatchState(phase: phase, recordingId: "", elapsedMs: 0, sentAtMs: 1, bookmarkCount: 0)
  }

  func testTitles() {
    XCTAssertEqual(WatchText.title(state("recording")), "Recording")
    XCTAssertEqual(WatchText.title(state("paused")), "Paused")
    XCTAssertEqual(WatchText.title(state("idle")), "Not recording")
  }

  func testTime() {
    XCTAssertEqual(WatchText.time(42_000), "0:42")
    XCTAssertEqual(WatchText.time(754_000), "12:34")
    XCTAssertEqual(WatchText.time(3_723_000), "1:02:03")
    XCTAssertEqual(WatchText.time(-5), "0:00")
  }

  func testBookmarks() {
    XCTAssertEqual(WatchText.bookmarks(0), "")
    XCTAssertEqual(WatchText.bookmarks(1), "1 bookmark")
    XCTAssertEqual(WatchText.bookmarks(2), "2 bookmarks")
  }
}
