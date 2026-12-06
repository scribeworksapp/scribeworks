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
