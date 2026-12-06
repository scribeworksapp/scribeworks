import XCTest

@testable import WatchLogic

/// Each test names one rule of C2. Remove the check it names from `WatchCommandGate` and that test fails:
/// - testDuplicateIdIsIgnored: the `seen.contains` guard
/// - testOldCommandIsStale / testFutureCommandIsStale / testEdgesOfTheWindowAreAccepted: the `abs(...) <= windowMs` check
/// - testUnknownCommandIsIgnored: the `commands.contains` check
/// - testMalformedBytesAreIgnored: the decode guard
/// - testTheFirstIdIsForgottenAfter64Others / testTheLast64IdsAreRemembered: the 64 capacity
/// - testAStaleCommandDoesNotUseUpItsId: remembering the id before the staleness check
/// - testConcurrentDuplicatesActOnce: the lock
final class WatchCommandGateTests: XCTestCase {
  private let now = 1_765_027_800_000

  private func data(
    id: String = "id-1", command: String = "bookmark", recordingId: String = "rec", sentAtMs: Int? = nil
  ) -> Data {
    WatchProtocol.encode(
      WatchCommand(id: id, command: command, recordingId: recordingId, sentAtMs: Int64(sentAtMs ?? now)))
  }

  func testFreshKnownCommandsAreAccepted() throws {
    let gate = WatchCommandGate()
    for (index, name) in ["pause", "resume", "bookmark", "stop"].enumerated() {
      let command = try XCTUnwrap(gate.accept(data(id: "c\(index)", command: name), nowMs: now))
      XCTAssertEqual(command.command, name)
      XCTAssertEqual(command.recordingId, "rec")
    }
  }

  func testGoldenCommandsAreAcceptedAtTheirOwnTime() throws {
    let gate = WatchCommandGate()
    for element in try Fixtures.elements("watch-command.json") {
      let sentAt = Int(try XCTUnwrap(WatchProtocol.decodeCommand(element)).sentAtMs)
      XCTAssertNotNil(gate.accept(element, nowMs: sentAt))
    }
  }

  func testDuplicateIdIsIgnored() {
    let gate = WatchCommandGate()
    XCTAssertNotNil(gate.accept(data(), nowMs: now))
    XCTAssertNil(gate.accept(data(), nowMs: now))
  }

  func testOldCommandIsStale() {
    XCTAssertNil(WatchCommandGate().accept(data(sentAtMs: now - 5_001), nowMs: now))
  }

  func testFutureCommandIsStale() {
    XCTAssertNil(WatchCommandGate().accept(data(sentAtMs: now + 5_001), nowMs: now))
  }

  func testEdgesOfTheWindowAreAccepted() {
    let gate = WatchCommandGate()
    XCTAssertNotNil(gate.accept(data(id: "a", sentAtMs: now - 5_000), nowMs: now))
    XCTAssertNotNil(gate.accept(data(id: "b", sentAtMs: now + 5_000), nowMs: now))
  }

  func testExtremeSentAtDoesNotTrapAndIsRejected() {
    let gate = WatchCommandGate()
    XCTAssertNil(gate.accept(data(id: "min", sentAtMs: Int.min), nowMs: now))
    XCTAssertNil(gate.accept(data(id: "max", sentAtMs: Int.max), nowMs: now))
    XCTAssertNil(gate.accept(data(id: "nowmin", sentAtMs: now + Int.min), nowMs: now))
    XCTAssertNil(gate.accept(data(id: "minnow", sentAtMs: Int.min), nowMs: Int.max))
  }

  func testUnknownCommandIsIgnored() {
    XCTAssertNil(WatchCommandGate().accept(data(command: "start"), nowMs: now))
  }

  func testMalformedBytesAreIgnored() {
    let gate = WatchCommandGate()
    XCTAssertNil(gate.accept(Data("nope".utf8), nowMs: now))
    XCTAssertNil(gate.accept(Data(#"{"v":2,"id":"a","command":"stop","recordingId":"r","sentAtMs":1}"#.utf8), nowMs: 1))
  }

  func testAStaleCommandDoesNotUseUpItsId() {
    let gate = WatchCommandGate()
    XCTAssertNil(gate.accept(data(id: "x", sentAtMs: now - 60_000), nowMs: now))
    XCTAssertNotNil(gate.accept(data(id: "x"), nowMs: now))
  }

  func testTheLast64IdsAreRemembered() {
    let gate = WatchCommandGate()
    for index in 0..<64 { XCTAssertNotNil(gate.accept(data(id: "c\(index)"), nowMs: now)) }
    for index in 0..<64 { XCTAssertNil(gate.accept(data(id: "c\(index)"), nowMs: now), "c\(index)") }
  }

  func testTheFirstIdIsForgottenAfter64Others() {
    let gate = WatchCommandGate()
    for index in 0..<65 { XCTAssertNotNil(gate.accept(data(id: "c\(index)"), nowMs: now)) }
    XCTAssertNotNil(gate.accept(data(id: "c0"), nowMs: now))
    XCTAssertNil(gate.accept(data(id: "c64"), nowMs: now))
  }

  func testConcurrentDuplicatesActOnce() {
    let gate = WatchCommandGate()
    let payload = data()
    let accepted = NSLock()
    var count = 0
    DispatchQueue.concurrentPerform(iterations: 200) { _ in
      if gate.accept(payload, nowMs: now) != nil {
        accepted.lock()
        count += 1
        accepted.unlock()
      }
    }
    XCTAssertEqual(count, 1)
  }

  // The recording-id rule the recorder applies under its own lock (Recorder.handleCardIntent).

  func testACommandForAnotherRecordingDoesNotMatch() {
    XCTAssertFalse(WatchCommandGate.matches(expected: "old", running: "new"))
  }

  func testACommandWhenIdleDoesNotMatch() {
    XCTAssertFalse(WatchCommandGate.matches(expected: "old", running: nil))
  }

  func testTheRunningRecordingMatches() {
    XCTAssertTrue(WatchCommandGate.matches(expected: "same", running: "same"))
  }

  func testTheCardsButtonsSendNoIdAndAlwaysMatch() {
    XCTAssertTrue(WatchCommandGate.matches(expected: nil, running: "any"))
    XCTAssertTrue(WatchCommandGate.matches(expected: nil, running: nil))
  }
}
