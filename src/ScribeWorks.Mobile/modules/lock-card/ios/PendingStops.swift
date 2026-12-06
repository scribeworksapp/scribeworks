import Foundation

/// One stopped recording that JS has not saved yet. The keys are the ones of the golden
/// `fixtures/pending-stops.json`, which the Android codec round-trips too.
struct PendingStop: Codable, Equatable {
  var id: String
  var fileUri: String
  var durationMs: Int
  var startedAtMs: Int
  var utcOffsetMinutes: Int
  var bookmarksMs: [Int]
  var startedFrom: StartedFrom

  init(
    id: String, fileUri: String, durationMs: Int, startedAtMs: Int, utcOffsetMinutes: Int, bookmarksMs: [Int],
    startedFrom: StartedFrom
  ) {
    self.id = id
    self.fileUri = fileUri
    self.durationMs = durationMs
    self.startedAtMs = startedAtMs
    self.utcOffsetMinutes = utcOffsetMinutes
    self.bookmarksMs = bookmarksMs
    self.startedFrom = startedFrom
  }

  /// Files written before the lock-screen start have no `startedFrom` key: they read as `.app` (C2). A property
  /// default would not change the synthesized decoding.
  init(from decoder: Decoder) throws {
    let container = try decoder.container(keyedBy: CodingKeys.self)
    id = try container.decode(String.self, forKey: .id)
    fileUri = try container.decode(String.self, forKey: .fileUri)
    durationMs = try container.decode(Int.self, forKey: .durationMs)
    startedAtMs = try container.decode(Int.self, forKey: .startedAtMs)
    utcOffsetMinutes = try container.decode(Int.self, forKey: .utcOffsetMinutes)
    bookmarksMs = try container.decode([Int].self, forKey: .bookmarksMs)
    startedFrom = try container.decodeIfPresent(StartedFrom.self, forKey: .startedFrom) ?? .app
  }

  private enum CodingKeys: String, CodingKey {
    case id, fileUri, durationMs, startedAtMs, utcOffsetMinutes, bookmarksMs, startedFrom
  }

  var asDictionary: [String: Any] {
    [
      "id": id,
      "fileUri": fileUri,
      "durationMs": durationMs,
      "startedAtMs": startedAtMs,
      "utcOffsetMinutes": utcOffsetMinutes,
      "bookmarksMs": bookmarksMs,
      "startedFrom": startedFrom.rawValue
    ]
  }
}

/// `<documents>/lock-card/pending-stops.json`: a JSON array of `PendingStop`, written atomically (temp file and
/// rename) and guarded by one lock. A missing file lists empty; acking an unknown id does nothing.
final class PendingStops {
  static let shared = PendingStops(
    fileURL: FileManager.default.urls(for: .documentDirectory, in: .userDomainMask)[0]
      .appendingPathComponent("lock-card", isDirectory: true)
      .appendingPathComponent("pending-stops.json"))

  private let fileURL: URL
  private let lock = NSLock()

  init(fileURL: URL) {
    self.fileURL = fileURL
  }

  func list() throws -> [PendingStop] {
    lock.lock()
    defer { lock.unlock() }
    return try read()
  }

  func append(_ stop: PendingStop) throws {
    lock.lock()
    defer { lock.unlock() }
    var stops = try read()
    stops.append(stop)
    try write(stops)
  }

  func ack(id: String) throws {
    lock.lock()
    defer { lock.unlock() }
    let stops = try read()
    let remaining = stops.filter { $0.id != id }
    if remaining.count != stops.count {
      try write(remaining)
    }
  }

  private func read() throws -> [PendingStop] {
    guard FileManager.default.fileExists(atPath: fileURL.path) else { return [] }
    return try JSONDecoder().decode([PendingStop].self, from: Data(contentsOf: fileURL))
  }

  private func write(_ stops: [PendingStop]) throws {
    try FileManager.default.createDirectory(
      at: fileURL.deletingLastPathComponent(), withIntermediateDirectories: true)
    let encoder = JSONEncoder()
    encoder.outputFormatting = [.prettyPrinted, .sortedKeys]
    try encoder.encode(stops).write(to: fileURL, options: .atomic)
  }
}
