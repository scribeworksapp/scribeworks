import XCTest

@testable import WatchLogic

/// Each test names one rule of C1. Remove the rule it names from `LiveCopyFiles` and that test fails:
/// - testAHeaderLeftUnfinishedByAKillIsRepaired: `repairHeader`
/// - testListLeavesOutTheOneBeingWritten: the `activeId` check
/// - the recover tests: the order and the guards of `recoverSteps`
/// - testAnM4aLeftAfterTheMove...: the four guards of `strayM4aIds`
/// - testSweep...: the two cases of `sweep`; testAnUnreadableJson...: `metaOrFallback`
/// - testRemoveDeletesTheCopyAndIgnoresUnknownAndUnsafeIds: `remove` and `isValidId`
final class LiveCopyFilesTests: XCTestCase {
  private var folder: URL!
  private let idA = "0a1b2c3d-0000-4000-8000-000000000001"
  private let idB = "0a1b2c3d-0000-4000-8000-000000000002"
  private let idC = "0a1b2c3d-0000-4000-8000-000000000003"

  override func setUpWithError() throws {
    folder = FileManager.default.temporaryDirectory.appendingPathComponent("live-copy-tests-\(UUID().uuidString)")
    try FileManager.default.createDirectory(at: folder, withIntermediateDirectories: true)
  }

  override func tearDownWithError() throws {
    try? FileManager.default.removeItem(at: folder)
  }

  private func writeCopy(
    _ id: String, milliseconds: Int, extraBytes: Int = 0, header: Data? = nil, in directory: URL? = nil
  ) throws {
    var data = header ?? LiveCopyFiles.header(dataBytes: 0)
    data.append(Data(repeating: 1, count: milliseconds * LiveCopyFiles.bytesPerMs + extraBytes))
    try data.write(to: LiveCopyFiles.wavURL(id, in: directory ?? folder))
  }

  private func le32(_ data: Data, at offset: Int) -> Int {
    (0..<4).reduce(0) { $0 | Int(data[offset + $1]) << (8 * $1) }
  }

  func testTheHeaderOfAnEmptyCopyIsAWavOf16BitMono16kHz() {
    let header = LiveCopyFiles.header(dataBytes: 64_000)
    XCTAssertEqual(header.count, LiveCopyFiles.dataOffset)
    XCTAssertEqual(String(decoding: header[0..<4], as: UTF8.self), "RIFF")
    XCTAssertEqual(le32(header, at: 4), 36 + 64_000)
    XCTAssertEqual(String(decoding: header[8..<16], as: UTF8.self), "WAVEfmt ")
    XCTAssertEqual(le32(header, at: 16), 16)
    XCTAssertEqual(Int(header[20]), 1)
    XCTAssertEqual(Int(header[22]), 1)
    XCTAssertEqual(le32(header, at: 24), 16_000)
    XCTAssertEqual(le32(header, at: 28), 32_000)
    XCTAssertEqual(Int(header[32]), 2)
    XCTAssertEqual(Int(header[34]), 16)
    XCTAssertEqual(String(decoding: header[36..<40], as: UTF8.self), "data")
    XCTAssertEqual(le32(header, at: 40), 64_000)
  }

  func testAHeaderLeftUnfinishedByAKillIsRepaired() throws {
    // A kill leaves the sizes of the first write (0) and maybe half a sample at the end.
    try writeCopy(idA, milliseconds: 90_000, extraBytes: 1)
    let url = LiveCopyFiles.wavURL(idA, in: folder)
    XCTAssertEqual(le32(try Data(contentsOf: url), at: 40), 0)

    let durationMs = try LiveCopyFiles.repairHeader(at: url)

    XCTAssertEqual(durationMs, 90_000)
    let repaired = try Data(contentsOf: url)
    XCTAssertEqual(le32(repaired, at: 40), 90_000 * 32)
    XCTAssertEqual(le32(repaired, at: 4), 36 + 90_000 * 32)
    XCTAssertEqual(repaired.count, 44 + 90_000 * 32, "the torn sample is dropped")
    XCTAssertEqual(try LiveCopyFiles.repairHeader(at: url), 90_000, "doing it again changes nothing")
    XCTAssertEqual(try Data(contentsOf: url), repaired)
  }

  func testAFileShorterThanItsHeaderCannotBeRepaired() throws {
    let url = LiveCopyFiles.wavURL(idA, in: folder)
    try Data(repeating: 0, count: 10).write(to: url)
    XCTAssertThrowsError(try LiveCopyFiles.repairHeader(at: url))
  }

  func testListLeavesOutTheOneBeingWritten() throws {
    try writeCopy(idA, milliseconds: 1_000)
    try writeCopy(idB, milliseconds: 2_500)
    try writeCopy(idC, milliseconds: 40_000)
    try Data("{}".utf8).write(to: LiveCopyFiles.metaURL(idA, in: folder))
    try Data(repeating: 0, count: 100).write(to: folder.appendingPathComponent("not-a-copy.txt"))

    XCTAssertEqual(
      LiveCopyFiles.list(in: folder, excluding: idB),
      [LiveCopyEntry(id: idA, durationMs: 1_000), LiveCopyEntry(id: idC, durationMs: 40_000)])
    XCTAssertEqual(LiveCopyFiles.list(in: folder, excluding: nil).count, 3, "the filter is what leaves it out")
    XCTAssertEqual(LiveCopyFiles.list(in: folder.appendingPathComponent("missing"), excluding: nil), [])
  }

  func testRemoveDeletesTheCopyAndIgnoresUnknownAndUnsafeIds() throws {
    try writeCopy(idA, milliseconds: 1_000)
    try writeCopy(idB, milliseconds: 1_000)
    try LiveCopyFiles.writeMeta(
      LiveCopyMeta(id: idA, startedAtMs: 1, utcOffsetMinutes: 0, startedFrom: "app"), in: folder)

    LiveCopyFiles.remove(id: idA, in: folder)
    LiveCopyFiles.remove(id: "no-such-copy", in: folder)
    LiveCopyFiles.remove(id: "../live-copy-tests", in: folder)

    XCTAssertEqual(LiveCopyFiles.list(in: folder, excluding: nil).map(\.id), [idB])
    XCTAssertNil(LiveCopyFiles.readMeta(id: idA, in: folder))
    XCTAssertFalse(LiveCopyFiles.isValidId("../x"))
    XCTAssertFalse(LiveCopyFiles.isValidId(""))
    XCTAssertTrue(LiveCopyFiles.isValidId(idA))
  }

  func testSweepRemovesAJsonWithNoCopyAndACopyTooShortForAHeaderButNotTheActiveOne() throws {
    try writeCopy(idA, milliseconds: 1_000)
    try LiveCopyFiles.writeMeta(LiveCopyMeta(id: idA, startedAtMs: 1, utcOffsetMinutes: 0, startedFrom: "app"), in: folder)
    // A kill after the move left only the json.
    try LiveCopyFiles.writeMeta(LiveCopyMeta(id: idB, startedAtMs: 1, utcOffsetMinutes: 0, startedFrom: "app"), in: folder)
    // The copy being written has its json first and its wav a moment later.
    try LiveCopyFiles.writeMeta(LiveCopyMeta(id: idC, startedAtMs: 1, utcOffsetMinutes: 0, startedFrom: "app"), in: folder)
    let short = "0a1b2c3d-0000-4000-8000-000000000004"
    try Data(repeating: 0, count: 10).write(to: LiveCopyFiles.wavURL(short, in: folder))

    let removed = LiveCopyFiles.sweep(in: folder, excludingActive: { idC })

    XCTAssertEqual(Set(removed), [idB, short])
    XCTAssertNotNil(LiveCopyFiles.readMeta(id: idA, in: folder), "a copy with its json stays")
    XCTAssertNotNil(LiveCopyFiles.readMeta(id: idC, in: folder), "the active copy stays")
    XCTAssertNil(LiveCopyFiles.readMeta(id: idB, in: folder))
    XCTAssertEqual(LiveCopyFiles.list(in: folder, excluding: nil).map(\.id), [idA])
  }

  func testAnUnreadableJsonDoesNotKeepACopyFromBecomingARecording() throws {
    try writeCopy(idA, milliseconds: 1_000)
    try Data("{not json".utf8).write(to: LiveCopyFiles.metaURL(idA, in: folder))
    let before = Date().timeIntervalSince1970 * 1000

    let meta = try XCTUnwrap(LiveCopyFiles.metaOrFallback(id: idA, in: folder, utcOffsetMinutes: 120))

    XCTAssertEqual(meta.id, idA)
    XCTAssertEqual(meta.utcOffsetMinutes, 120)
    XCTAssertEqual(meta.startedFrom, "app")
    XCTAssertEqual(Double(meta.startedAtMs), before, accuracy: 60_000, "taken from when the copy was created")
    XCTAssertNil(LiveCopyFiles.metaOrFallback(id: idB, in: folder, utcOffsetMinutes: 0), "no copy, no meta")
    let good = LiveCopyMeta(id: idA, startedAtMs: 42, utcOffsetMinutes: -60, startedFrom: "lockScreen")
    try LiveCopyFiles.writeMeta(good, in: folder)
    XCTAssertEqual(LiveCopyFiles.metaOrFallback(id: idA, in: folder, utcOffsetMinutes: 120), good)
  }

  func testAnM4aLeftAfterTheMoveIsFoundOnlyWhenAPendingStopNamesTheMovedWav() throws {
    let recordings = folder.appendingPathComponent("recordings")
    try FileManager.default.createDirectory(at: recordings, withIntermediateDirectories: true)
    func touch(_ name: String) throws { try Data([1]).write(to: recordings.appendingPathComponent(name)) }
    func ref(_ id: String, _ ext: String) -> PendingRef { PendingRef(id: id, fileUri: "file:///d/recordings/\(id).\(ext)") }
    let live = folder.appendingPathComponent("live")
    try FileManager.default.createDirectory(at: live, withIntermediateDirectories: true)

    // idA: killed after the move, before the m4a was deleted.
    try touch("\(idA).wav")
    try touch("\(idA).m4a")
    // idB: a good m4a, its pending stop names the m4a.
    try touch("\(idB).m4a")
    // idC: pending stop names the wav but the move has not happened (the copy is still in live).
    try touch("\(idC).wav")
    try touch("\(idC).m4a")
    try writeCopy(idC, milliseconds: 100, in: live)

    let stray = LiveCopyFiles.strayM4aIds(
      pending: [ref(idA, "wav"), ref(idB, "m4a"), ref(idC, "wav")], live: live, recordings: recordings)

    XCTAssertEqual(stray, [idA])
    XCTAssertEqual(
      LiveCopyFiles.strayM4aIds(pending: [], live: live, recordings: recordings), [], "no pending stop, no clean-up")
  }

  func testTheMetaRoundTrips() throws {
    let meta = LiveCopyMeta(id: idA, startedAtMs: 1_765_000_000_000, utcOffsetMinutes: -300, startedFrom: "lockScreen")
    try LiveCopyFiles.writeMeta(meta, in: folder)
    XCTAssertEqual(LiveCopyFiles.readMeta(id: idA, in: folder), meta)
    XCTAssertNil(LiveCopyFiles.readMeta(id: idB, in: folder))
  }

  func testTheStepsOfRecoveringAreAppendMoveDeleteTheM4a() {
    XCTAssertEqual(
      LiveCopyFiles.recoverSteps(id: idA, liveWavExists: true, pending: []),
      [.appendPendingStop, .moveWav, .deleteM4a])
    XCTAssertEqual(
      LiveCopyFiles.recoverSteps(
        id: idA, liveWavExists: true, pending: [PendingRef(id: idB, fileUri: "file:///d/recordings/\(idB).m4a")]),
      [.appendPendingStop, .moveWav, .deleteM4a],
      "another recording's pending stop is no reason to wait")
  }

  func testOnlyTheMoveIsLeftWhenAPendingStopForTheWavExists() {
    let pending = [PendingRef(id: idA, fileUri: "file:///d/recordings/\(idA).wav")]
    XCTAssertEqual(LiveCopyFiles.recoverSteps(id: idA, liveWavExists: true, pending: pending), [.moveWav])
    XCTAssertEqual(
      LiveCopyFiles.recoverSteps(id: idA, liveWavExists: false, pending: pending), [],
      "the move is already done")
  }

  func testNothingIsDoneWhenAnotherPendingStopHasTheId() {
    let pending = [PendingRef(id: idA, fileUri: "file:///d/recordings/\(idA).m4a")]
    XCTAssertEqual(LiveCopyFiles.recoverSteps(id: idA, liveWavExists: true, pending: pending), [])
  }

  func testNothingIsDoneForAnUnknownId() {
    XCTAssertEqual(LiveCopyFiles.recoverSteps(id: idA, liveWavExists: false, pending: []), [])
  }
}
