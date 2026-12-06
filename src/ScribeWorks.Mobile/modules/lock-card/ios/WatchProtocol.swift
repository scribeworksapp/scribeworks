import Foundation

// The two messages between the phone and a watch (C1, C2). Pure Foundation: this file is compiled into the phone app,
// the watch app and the swift-tests package, and `targets/watch/WatchProtocol.swift` is a byte-identical copy.
// There is no field for a title, a person or transcript text, and there must never be one.

struct WatchState: Codable, Equatable {
  var v: Int
  var phase: String  // "recording" | "paused" | "idle"
  var recordingId: String  // "" when idle
  var elapsedMs: Int64
  var sentAtMs: Int64
  var bookmarkCount: Int

  init(phase: String, recordingId: String, elapsedMs: Int64, sentAtMs: Int64, bookmarkCount: Int) {
    self.v = 1
    self.phase = phase
    self.recordingId = recordingId
    self.elapsedMs = elapsedMs
    self.sentAtMs = sentAtMs
    self.bookmarkCount = bookmarkCount
  }
}

struct WatchCommand: Codable, Equatable {
  var v: Int
  var id: String
  var command: String  // "pause" | "resume" | "bookmark" | "stop"
  var recordingId: String
  var sentAtMs: Int64

  init(id: String, command: String, recordingId: String, sentAtMs: Int64) {
    self.v = 1
    self.id = id
    self.command = command
    self.recordingId = recordingId
    self.sentAtMs = sentAtMs
  }
}

enum WatchProtocol {
  static let statePath = "/scribeworks/recorder/state"
  static let commandPath = "/scribeworks/recorder/command"
  static let phases: Set<String> = ["recording", "paused", "idle"]

  static func encode(_ state: WatchState) -> Data {
    encodeValue(state)
  }

  static func encode(_ command: WatchCommand) -> Data {
    encodeValue(command)
  }

  /// Nil when `v` isn't 1, a field is missing or of the wrong type, or the phase is unknown. Unknown keys are ignored.
  static func decodeState(_ data: Data) -> WatchState? {
    guard let state = try? JSONDecoder().decode(WatchState.self, from: data),
      state.v == 1, phases.contains(state.phase)
    else { return nil }
    return state
  }

  /// Nil when `v` isn't 1 or a field is missing or of the wrong type. An unknown command decodes; the gate drops it.
  static func decodeCommand(_ data: Data) -> WatchCommand? {
    guard let command = try? JSONDecoder().decode(WatchCommand.self, from: data), command.v == 1
    else { return nil }
    return command
  }

  /// C1's mapping from the recorder's status dictionary (`status.phase`, `.id`, `.elapsedMs`, `.bookmarkCount`).
  static func stateFromStatus(_ status: [String: Any?], sentAtMs: Int) -> WatchState {
    let phase = (status["phase"] as? String).flatMap { phases.contains($0) ? $0 : nil } ?? "idle"
    let idle = phase == "idle"
    return WatchState(
      phase: phase,
      recordingId: idle ? "" : (status["id"] as? String) ?? "",
      elapsedMs: idle ? 0 : Int64(integer(status["elapsedMs"])),
      sentAtMs: Int64(sentAtMs),
      bookmarkCount: idle ? 0 : integer(status["bookmarkCount"]))
  }

  private static func integer(_ value: Any??) -> Int {
    switch value {
    case let .some(.some(number as Int)): return number
    case let .some(.some(number as Double)): return Int(number)
    default: return 0
    }
  }

  private static func encodeValue<T: Encodable>(_ value: T) -> Data {
    let encoder = JSONEncoder()
    encoder.outputFormatting = [.sortedKeys]
    // A struct of strings and integers always encodes.
    return (try? encoder.encode(value)) ?? Data()
  }
}
