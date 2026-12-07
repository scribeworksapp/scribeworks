import XCTest

@testable import WatchLogic

/// Remove a branch of `StateOrder.apply` and the test named for it fails.
final class StateOrderTests: XCTestCase {
  private func state(_ sentAtMs: Int64, phase: String = "recording", elapsedMs: Int64 = 0) -> WatchState {
    WatchState(phase: phase, recordingId: "rec", elapsedMs: elapsedMs, sentAtMs: sentAtMs, bookmarkCount: 0)
  }

  func testTheFirstStateIsApplied() {
    XCTAssertEqual(StateOrder.apply(current: nil, incoming: state(10)), state(10))
  }

  func testANewerStateReplacesTheCurrentOne() {
    XCTAssertEqual(StateOrder.apply(current: state(10), incoming: state(11)), state(11))
  }

  func testAnOlderStateNeverOverwritesANewerOne() {
    let idle = state(2_000_000, phase: "idle")
    XCTAssertEqual(StateOrder.apply(current: idle, incoming: state(1_999_000)), idle)
  }

  func testAnEqualSentAtDoesNotReplace() {
    let current = state(10, elapsedMs: 1)
    XCTAssertEqual(StateOrder.apply(current: current, incoming: state(10, elapsedMs: 2)), current)
  }

  func testExactlyTenMinutesOlderIsStillIgnored() {
    let current = state(1_000_000)
    XCTAssertEqual(StateOrder.apply(current: current, incoming: state(1_000_000 - 600_000)), current)
  }

  func testMoreThanTenMinutesOlderIsTheNewTruth() {
    let incoming = state(1_000_000 - 600_001)
    XCTAssertEqual(StateOrder.apply(current: state(1_000_000), incoming: incoming), incoming)
  }

  func testExtremeSentAtDoesNotTrap() {
    let low = state(Int64.min)
    let high = state(Int64.max)
    XCTAssertEqual(StateOrder.apply(current: low, incoming: high), high)
    XCTAssertEqual(StateOrder.apply(current: high, incoming: low), low)
    XCTAssertEqual(StateOrder.apply(current: state(0), incoming: low), low)
    XCTAssertEqual(StateOrder.apply(current: high, incoming: high), high)
  }

  func testLinkStateNeedsReachabilityAndAState() {
    let latest = state(1)
    XCTAssertEqual(linkState(reachable: true, latest: latest), .connected(latest))
    XCTAssertEqual(linkState(reachable: false, latest: latest), .notConnected)
    XCTAssertEqual(linkState(reachable: true, latest: nil), .notConnected)
  }
}
