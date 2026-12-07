import XCTest

@testable import WatchLogic

private final class FakePort: WatchSessionPort {
  var isReachable = true
  var receivedContext: Data?
  var sent: [Data] = []
  /// Called with the callbacks of each send; the test decides which fire.
  var onSend: (([String: Any]) -> Void, (Error) -> Void) -> Void = { reply, _ in reply(["ok": true]) }

  func send(_ message: Data, reply: @escaping ([String: Any]) -> Void, error: @escaping (Error) -> Void) {
    sent.append(message)
    onSend(reply, error)
  }
}

private struct Boom: Error {}

/// Remove a rule from `WatchLinkCore` or `result(reply:error:)` and the test named for it fails.
final class WatchLinkCoreTests: XCTestCase {
  private func state(_ sentAtMs: Int64, phase: String = "recording") -> WatchState {
    WatchState(phase: phase, recordingId: "rec", elapsedMs: 5, sentAtMs: sentAtMs, bookmarkCount: 1)
  }

  private func make(_ port: FakePort) -> WatchLinkCore {
    var n = 0
    return WatchLinkCore(
      port: port, makeId: { n += 1; return "id-\(n)" }, nowMs: { 42 })
  }

  func testNotReachableWithNoContextIsNotConnectedAndSendsNothing() async {
    let port = FakePort()
    port.isReachable = false
    let core = make(port)
    XCTAssertEqual(core.current(), .notConnected)
    let outcome = await core.send("stop", recordingId: "rec")
    XCTAssertEqual(outcome, .notConnected)
    XCTAssertTrue(port.sent.isEmpty)
  }

  func testReachableWithNoContextIsConnectedAndIdle() {
    let core = make(FakePort())
    XCTAssertEqual(
      core.current(),
      .connected(WatchState(phase: "idle", recordingId: "", elapsedMs: 0, sentAtMs: 0, bookmarkCount: 0)))
  }

  func testActivationReadsTheContextTheIPhoneLeftBehind() {
    let port = FakePort()
    port.receivedContext = WatchProtocol.encode(state(10))
    XCTAssertEqual(make(port).activated(), .connected(state(10)))
  }

  func testNewerContextReplacesAndOlderDoesNot() {
    let core = make(FakePort())
    XCTAssertEqual(core.contextReceived(WatchProtocol.encode(state(10))), .connected(state(10)))
    XCTAssertEqual(core.contextReceived(WatchProtocol.encode(state(11, phase: "paused"))), .connected(state(11, phase: "paused")))
    XCTAssertEqual(
      core.contextReceived(WatchProtocol.encode(state(5))), .connected(state(11, phase: "paused")),
      "an older context must not replace a newer one")
  }

  func testUndecodableContextKeepsTheOldState() {
    let core = make(FakePort())
    _ = core.contextReceived(WatchProtocol.encode(state(10)))
    XCTAssertEqual(core.contextReceived(Data("not json".utf8)), .connected(state(10)))
  }

  func testReachabilityLossWithoutNewContextIsNotConnected() {
    let port = FakePort()
    let core = make(port)
    _ = core.contextReceived(WatchProtocol.encode(state(10)))
    port.isReachable = false
    XCTAssertEqual(core.reachabilityChanged(), .notConnected)
    XCTAssertEqual(core.current(), .notConnected)
  }

  func testAContextAfterTheLossIsShownEvenWhileUnreachable() {
    let port = FakePort()
    let core = make(port)
    port.isReachable = false
    _ = core.reachabilityChanged()
    XCTAssertEqual(core.contextReceived(WatchProtocol.encode(state(20))), .connected(state(20)))
  }

  func testOkReplyIsSent() async {
    let port = FakePort()
    let outcome = await make(port).send("pause", recordingId: "rec")
    XCTAssertEqual(outcome, .sent)
  }

  func testErrorIsFailed() async {
    let port = FakePort()
    port.onSend = { _, error in error(Boom()) }
    let outcome = await make(port).send("pause", recordingId: "rec")
    XCTAssertEqual(outcome, .failed)
  }

  func testMalformedReplyIsFailed() async {
    let port = FakePort()
    port.onSend = { reply, _ in reply(["ok": "yes"]) }
    let outcome = await make(port).send("pause", recordingId: "rec")
    XCTAssertEqual(outcome, .failed)
  }

  func testBothReplyAndErrorResumeOnce() async {
    let port = FakePort()
    port.onSend = { reply, error in
      reply(["ok": true])
      error(Boom())
      reply(["ok": true])
    }
    // A second resume traps, so reaching the assertion proves it resumed once; the first callback wins.
    let outcome = await make(port).send("stop", recordingId: "rec")
    XCTAssertEqual(outcome, .sent)
  }

  func testEachSendHasAFreshIdAndTheGivenRecordingId() async {
    let port = FakePort()
    let core = make(port)
    _ = await core.send("bookmark", recordingId: "rec-1")
    _ = await core.send("bookmark", recordingId: "rec-2")
    let commands = port.sent.compactMap(WatchProtocol.decodeCommand)
    XCTAssertEqual(commands.map(\.id), ["id-1", "id-2"])
    XCTAssertEqual(commands.map(\.recordingId), ["rec-1", "rec-2"])
    XCTAssertEqual(commands.map(\.command), ["bookmark", "bookmark"])
    XCTAssertEqual(commands.map(\.sentAtMs), [42, 42])
  }

  func testDefaultIdGeneratorGivesDistinctValidUUIDs() async {
    let port = FakePort()
    let core = WatchLinkCore(port: port)
    _ = await core.send("pause", recordingId: "rec")
    _ = await core.send("pause", recordingId: "rec")
    let ids = port.sent.compactMap(WatchProtocol.decodeCommand).map(\.id)
    XCTAssertEqual(ids.count, 2)
    XCTAssertNotEqual(ids[0], ids[1])
    XCTAssertTrue(ids.allSatisfy { UUID(uuidString: $0) != nil })
  }

  func testSendsOnceAndNeverRetriesAfterAFailure() async {
    let port = FakePort()
    port.onSend = { _, error in error(Boom()) }
    _ = await make(port).send("stop", recordingId: "rec")
    XCTAssertEqual(port.sent.count, 1)
  }
}
