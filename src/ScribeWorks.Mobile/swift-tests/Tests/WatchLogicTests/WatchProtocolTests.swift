import XCTest

@testable import WatchLogic

final class WatchProtocolTests: XCTestCase {
  func testStateGoldensRoundTrip() throws {
    let elements = try Fixtures.elements("watch-state.json")
    XCTAssertEqual(elements.count, 3)
    let phases = try elements.map { try XCTUnwrap(WatchProtocol.decodeState($0)).phase }
    XCTAssertEqual(phases, ["recording", "paused", "idle"])
    for element in elements {
      let state = try XCTUnwrap(WatchProtocol.decodeState(element))
      XCTAssertEqual(WatchProtocol.decodeState(WatchProtocol.encode(state)), state)
    }
  }

  func testStateGoldenValues() throws {
    let recording = try XCTUnwrap(WatchProtocol.decodeState(Fixtures.elements("watch-state.json")[0]))
    XCTAssertEqual(
      recording,
      WatchState(
        phase: "recording", recordingId: "6f1c2a52-8a4b-4d0e-9a51-2f3c7e9b1d10", elapsedMs: 754_000,
        sentAtMs: 1_765_027_800_000, bookmarkCount: 2))
  }

  func testCommandGoldensRoundTrip() throws {
    let elements = try Fixtures.elements("watch-command.json")
    XCTAssertEqual(elements.count, 4)
    let names = try elements.map { try XCTUnwrap(WatchProtocol.decodeCommand($0)).command }
    XCTAssertEqual(names, ["pause", "resume", "bookmark", "stop"])
    for element in elements {
      let command = try XCTUnwrap(WatchProtocol.decodeCommand(element))
      XCTAssertEqual(WatchProtocol.decodeCommand(WatchProtocol.encode(command)), command)
    }
  }

  func testEncodedStateHasExactlyTheC1Keys() throws {
    let state = try XCTUnwrap(WatchProtocol.decodeState(Fixtures.elements("watch-state.json")[0]))
    let object = try JSONSerialization.jsonObject(with: WatchProtocol.encode(state)) as! [String: Any]
    XCTAssertEqual(
      Set(object.keys), ["v", "phase", "recordingId", "elapsedMs", "sentAtMs", "bookmarkCount"])
  }

  func testStateWithAMissingFieldDecodesToNil() {
    let json = #"{"v":1,"phase":"recording","recordingId":"a","elapsedMs":1,"sentAtMs":2}"#
    XCTAssertNil(WatchProtocol.decodeState(Data(json.utf8)))
  }

  func testStateWithAWrongTypeDecodesToNil() {
    let json = #"{"v":1,"phase":"recording","recordingId":"a","elapsedMs":"1","sentAtMs":2,"bookmarkCount":0}"#
    XCTAssertNil(WatchProtocol.decodeState(Data(json.utf8)))
  }

  func testStateWithVersion2DecodesToNil() {
    let json = #"{"v":2,"phase":"recording","recordingId":"a","elapsedMs":1,"sentAtMs":2,"bookmarkCount":0}"#
    XCTAssertNil(WatchProtocol.decodeState(Data(json.utf8)))
  }

  func testStateWithAnUnknownPhaseDecodesToNil() {
    let json = #"{"v":1,"phase":"stopped","recordingId":"a","elapsedMs":1,"sentAtMs":2,"bookmarkCount":0}"#
    XCTAssertNil(WatchProtocol.decodeState(Data(json.utf8)))
  }

  func testStateIgnoresAnUnknownKey() throws {
    let json = #"{"v":1,"phase":"paused","recordingId":"a","elapsedMs":1,"sentAtMs":2,"bookmarkCount":0,"extra":true}"#
    XCTAssertEqual(try XCTUnwrap(WatchProtocol.decodeState(Data(json.utf8))).phase, "paused")
  }

  func testCommandWithAMissingFieldWrongTypeOrVersion2DecodesToNil() {
    let missing = #"{"v":1,"id":"a","command":"stop","sentAtMs":2}"#
    let wrongType = #"{"v":1,"id":"a","command":"stop","recordingId":"r","sentAtMs":"2"}"#
    let version2 = #"{"v":2,"id":"a","command":"stop","recordingId":"r","sentAtMs":2}"#
    for json in [missing, wrongType, version2] {
      XCTAssertNil(WatchProtocol.decodeCommand(Data(json.utf8)), json)
    }
  }

  func testCommandIgnoresAnUnknownKey() {
    let json = #"{"v":1,"id":"a","command":"stop","recordingId":"r","sentAtMs":2,"extra":1}"#
    XCTAssertNotNil(WatchProtocol.decodeCommand(Data(json.utf8)))
  }

  func testGarbageDecodesToNil() {
    XCTAssertNil(WatchProtocol.decodeState(Data("nope".utf8)))
    XCTAssertNil(WatchProtocol.decodeCommand(Data()))
  }

  // C1's mapping from the recorder's status dictionary.

  func testStatusRecordingMapsToRecording() {
    let status: [String: Any?] = [
      "phase": "recording", "id": "abc", "elapsedMs": 754_000, "meteringDb": -30.0, "bookmarkCount": 2
    ]
    XCTAssertEqual(
      WatchProtocol.stateFromStatus(status, sentAtMs: 99),
      WatchState(phase: "recording", recordingId: "abc", elapsedMs: 754_000, sentAtMs: 99, bookmarkCount: 2))
  }

  func testStatusPausedMapsToPaused() {
    let status: [String: Any?] = [
      "phase": "paused", "id": "abc", "elapsedMs": 112_000, "meteringDb": nil, "bookmarkCount": 0
    ]
    XCTAssertEqual(
      WatchProtocol.stateFromStatus(status, sentAtMs: 5),
      WatchState(phase: "paused", recordingId: "abc", elapsedMs: 112_000, sentAtMs: 5, bookmarkCount: 0))
  }

  func testStatusIdleMapsToEmptyIdAndZeros() {
    let status: [String: Any?] = [
      "phase": "idle", "id": "abc", "elapsedMs": 754_000, "meteringDb": nil, "bookmarkCount": 3
    ]
    XCTAssertEqual(
      WatchProtocol.stateFromStatus(status, sentAtMs: 7),
      WatchState(phase: "idle", recordingId: "", elapsedMs: 0, sentAtMs: 7, bookmarkCount: 0))
  }

  func testStatusNeverCarriesAnythingButTheFiveFields() throws {
    let status: [String: Any?] = [
      "phase": "recording", "id": "abc", "elapsedMs": 1, "title": "Board meeting", "bookmarkCount": 1
    ]
    let json = String(decoding: WatchProtocol.encode(WatchProtocol.stateFromStatus(status, sentAtMs: 1)), as: UTF8.self)
    XCTAssertFalse(json.contains("Board"))
    XCTAssertFalse(json.contains("title"))
  }
}
