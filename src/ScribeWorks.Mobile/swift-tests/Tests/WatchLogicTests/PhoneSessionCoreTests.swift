import XCTest

@testable import WatchLogic

/// Each test names the rule it holds. Remove the code it names and that test fails:
/// - testActivateActivatesOnce: the `first` guard in `activate`
/// - testActivationCompletingSendsTheLastState / testInstallingTheWatchAppSendsTheLatest: `sessionStateDidChange`
/// - testPublishWhileNotPairedSendsNothing / ...NotInstalled... / ...NotActivated...: the three checks in `sendLastLocked`
/// - testAFreshCommandPostsOnceAndRepliesOnce: the post, and `defer { reply }`
/// - testADuplicateCommandPostsNothingAndRepliesOnce / testAStaleCommandPostsNothingAndRepliesOnce: the gate; the
///   `replies.count == 1` assertion fails if the reply is dropped or called twice
/// - testAnUndecodableMessageRepliesOnceAndPostsNothing / testAMessageWithoutACommandRepliesOnce: the guard
/// - testAPublishWaitsForAnActivationReplayInFlight: the core's `lock` held across `updateContext`; without it the
///   newer publish reaches the port while the replay is blocked, so the wait assertion fails and the order inverts
/// - testAPublishWaitsForAnActivationReplayInFlight: the core's `lock` held across `updateContext`; without it the
///   newer publish reaches the port while the replay is blocked, so the wait assertion fails and the order inverts
/// - testTheReplyCarriesOkOnly: the reply's content (no state)
final class PhoneSessionCoreTests: XCTestCase {
  private let now = 1_765_027_800_000

  private final class FakePort: PhoneSessionPort {
    var isActivated = true
    var isPaired = true
    var isWatchAppInstalled = true
    var activations = 0
    var contexts: [Data] = []
    func activate() { activations += 1 }
    func updateContext(_ data: Data) throws { contexts.append(data) }
  }

  private var port = FakePort()
  private var posted: [(String, String)] = []
  private var core: PhoneSessionCore!

  override func setUp() {
    port = FakePort()
    posted = []
    core = PhoneSessionCore(port: port, now: { [now] in now }, post: { [unowned self] in posted.append(($0, $1)) })
  }

  private func state(_ sentAtMs: Int64, phase: String = "recording") -> WatchState {
    WatchState(phase: phase, recordingId: "rec", elapsedMs: 1_000, sentAtMs: sentAtMs, bookmarkCount: 0)
  }

  private func command(id: String = "c1", sentAtMs: Int? = nil) -> Data {
    WatchProtocol.encode(
      WatchCommand(id: id, command: "stop", recordingId: "rec", sentAtMs: Int64(sentAtMs ?? now)))
  }

  private func handle(_ data: Data?) -> [[String: Any]] {
    var replies: [[String: Any]] = []
    core.handleCommand(data, reply: { replies.append($0) })
    return replies
  }

  /// A port whose first `updateContext` blocks until released, to hold one send in flight.
  private final class BlockingPort: PhoneSessionPort {
    var isActivated = false
    let isPaired = true
    let isWatchAppInstalled = true
    let entered = DispatchSemaphore(value: 0)
    let release = DispatchSemaphore(value: 0)
    private let guardLock = NSLock()
    private var calls = 0
    private var written: [Data] = []
    func activate() {}
    func updateContext(_ data: Data) throws {
      guardLock.lock()
      calls += 1
      let first = calls == 1
      guardLock.unlock()
      if first {
        entered.signal()
        _ = release.wait(timeout: .now() + 5)
      }
      guardLock.lock()
      written.append(data)
      guardLock.unlock()
    }
    var contexts: [Data] {
      guardLock.lock()
      defer { guardLock.unlock() }
      return written
    }
  }

  func testAPublishWaitsForAnActivationReplayInFlight() {
    let blocking = BlockingPort()
    let core = PhoneSessionCore(port: blocking, now: { [now] in now }, post: { _, _ in })
    core.publish(state(1))  // kept: the session is not activated yet
    blocking.isActivated = true

    let replayDone = DispatchSemaphore(value: 0)
    let publishDone = DispatchSemaphore(value: 0)
    // A: the activation replay of the old state; it blocks inside the port.
    DispatchQueue.global().async {
      core.sessionStateDidChange()
      replayDone.signal()
    }
    XCTAssertEqual(blocking.entered.wait(timeout: .now() + 5), .success, "the replay never reached the port")
    // B: a newer state published while A is in flight.
    DispatchQueue.global().async {
      core.publish(self.state(2))
      publishDone.signal()
    }
    // B must still be waiting, and must not have reached the port.
    XCTAssertEqual(publishDone.wait(timeout: .now() + 0.3), .timedOut, "publish ran while a send was in flight")
    XCTAssertTrue(blocking.contexts.isEmpty)

    blocking.release.signal()
    XCTAssertEqual(replayDone.wait(timeout: .now() + 5), .success)
    XCTAssertEqual(publishDone.wait(timeout: .now() + 5), .success)
    XCTAssertEqual(blocking.contexts, [WatchProtocol.encode(state(1)), WatchProtocol.encode(state(2))])
  }

  func testActivateActivatesOnce() {
    core.activate()
    core.activate()
    XCTAssertEqual(port.activations, 1)
  }

  func testActivationCompletingSendsTheLastState() {
    port.isActivated = false
    core.publish(state(1))
    core.publish(state(2))
    XCTAssertEqual(port.contexts.count, 0)
    port.isActivated = true
    core.sessionStateDidChange()
    XCTAssertEqual(port.contexts, [WatchProtocol.encode(state(2))])
  }

  func testPublishWhileNotActivatedSendsNothing() {
    port.isActivated = false
    core.publish(state(1))
    XCTAssertTrue(port.contexts.isEmpty)
  }

  func testPublishWhileNotPairedSendsNothing() {
    port.isPaired = false
    core.publish(state(1))
    XCTAssertTrue(port.contexts.isEmpty)
  }

  func testPublishWhileTheWatchAppIsNotInstalledSendsNothing() {
    port.isWatchAppInstalled = false
    core.publish(state(1))
    XCTAssertTrue(port.contexts.isEmpty)
  }

  func testInstallingTheWatchAppSendsTheLatest() {
    port.isWatchAppInstalled = false
    core.publish(state(1))
    core.publish(state(2))
    port.isWatchAppInstalled = true
    core.sessionStateDidChange()
    XCTAssertEqual(port.contexts, [WatchProtocol.encode(state(2))])
  }

  func testPublishWhenReadySendsTheC1Bytes() {
    core.publish(state(5))
    XCTAssertEqual(port.contexts, [WatchProtocol.encode(state(5))])
  }

  func testAFreshCommandPostsOnceAndRepliesOnce() {
    let replies = handle(command())
    XCTAssertEqual(posted.count, 1)
    XCTAssertEqual(posted.first?.0, "stop")
    XCTAssertEqual(posted.first?.1, "rec")
    XCTAssertEqual(replies.count, 1)
  }

  func testTheReplyCarriesOkOnly() {
    let reply = handle(command()).first
    XCTAssertEqual(reply?.count, 1)
    XCTAssertEqual(reply?["ok"] as? Bool, true)
  }

  func testADuplicateCommandPostsNothingAndRepliesOnce() {
    _ = handle(command())
    let replies = handle(command())
    XCTAssertEqual(posted.count, 1)
    XCTAssertEqual(replies.count, 1)
  }

  func testAStaleCommandPostsNothingAndRepliesOnce() {
    let replies = handle(command(sentAtMs: now - 5_001))
    XCTAssertTrue(posted.isEmpty)
    XCTAssertEqual(replies.count, 1)
  }

  func testAnUndecodableMessageRepliesOnceAndPostsNothing() {
    let replies = handle(Data("not json".utf8))
    XCTAssertTrue(posted.isEmpty)
    XCTAssertEqual(replies.count, 1)
  }

  func testAMessageWithoutACommandRepliesOnce() {
    let replies = handle(nil)
    XCTAssertTrue(posted.isEmpty)
    XCTAssertEqual(replies.count, 1)
  }
}
