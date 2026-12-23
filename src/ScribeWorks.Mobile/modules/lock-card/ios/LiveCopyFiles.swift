import Foundation

/// A copy on disk that is not being written.
struct LiveCopyEntry: Equatable {
  let id: String
  let durationMs: Int
}

/// `<id>.json` beside the copy: what a pending stop needs when the copy has to become the recording.
struct LiveCopyMeta: Codable, Equatable {
  var id: String
  var startedAtMs: Int
  var utcOffsetMinutes: Int
  var startedFrom: String
}

/// A pending stop as far as recovering a copy cares: its id and file.
struct PendingRef: Equatable {
  let id: String
  let fileUri: String
}

/// The steps of turning a leftover copy into a recording, in the order they run.
enum RecoverStep: Equatable {
  case appendPendingStop
  case moveWav
  case deleteM4a
}

enum LiveCopyFilesError: Error {
  case tooShort
}

/// The readable copy's files: 16-bit little-endian mono 16 kHz PCM behind a 44-byte WAV header. Pure over a folder
/// given to it.
enum LiveCopyFiles {
  static let dataOffset = 44
  static let bytesPerMs = 32

  /// Ids are the recorder's lowercase UUIDs: nothing that can leave the folder.
  static func isValidId(_ id: String) -> Bool {
    !id.isEmpty && id.count <= 64 && id.allSatisfy { $0.isASCII && ($0.isHexDigit || $0 == "-") }
  }

  static func wavURL(_ id: String, in folder: URL) -> URL {
    folder.appendingPathComponent("\(id).wav")
  }

  static func metaURL(_ id: String, in folder: URL) -> URL {
    folder.appendingPathComponent("\(id).json")
  }

  static func header(dataBytes: Int) -> Data {
    var data = Data()
    func text(_ value: String) { data.append(contentsOf: Array(value.utf8)) }
    func u32(_ value: Int) {
      var little = UInt32(truncatingIfNeeded: value).littleEndian
      withUnsafeBytes(of: &little) { data.append(contentsOf: $0) }
    }
    func u16(_ value: Int) {
      var little = UInt16(truncatingIfNeeded: value).littleEndian
      withUnsafeBytes(of: &little) { data.append(contentsOf: $0) }
    }
    text("RIFF")
    u32(36 + dataBytes)
    text("WAVE")
    text("fmt ")
    u32(16)
    u16(1)
    u16(1)
    u32(16_000)
    u32(32_000)
    u16(2)
    u16(16)
    text("data")
    u32(dataBytes)
    return data
  }

  /// Whole samples behind the header of a file this long.
  static func dataBytes(inFileOfSize size: Int) -> Int {
    let bytes = max(0, size - dataOffset)
    return bytes - bytes % 2
  }

  static func durationMs(forFileSize size: Int) -> Int {
    dataBytes(inFileOfSize: size) / bytesPerMs
  }

  /// Writes the sizes a kill left unfinished from the file's own length and drops a torn last sample. Returns the
  /// duration. Doing it again changes nothing.
  @discardableResult
  static func repairHeader(at url: URL) throws -> Int {
    let handle = try FileHandle(forUpdating: url)
    defer { try? handle.close() }
    let size = Int(try handle.seekToEnd())
    guard size >= dataOffset else { throw LiveCopyFilesError.tooShort }
    let bytes = dataBytes(inFileOfSize: size)
    try handle.seek(toOffset: 0)
    try handle.write(contentsOf: header(dataBytes: bytes))
    if size > dataOffset + bytes { try handle.truncate(atOffset: UInt64(dataOffset + bytes)) }
    return bytes / bytesPerMs
  }

  /// Every copy in the folder except the one being written, in id order.
  static func list(in folder: URL, excluding activeId: String?) -> [LiveCopyEntry] {
    let manager = FileManager.default
    guard let names = try? manager.contentsOfDirectory(atPath: folder.path) else { return [] }
    return names.sorted().compactMap { name in
      guard name.hasSuffix(".wav") else { return nil }
      let id = String(name.dropLast(4))
      guard isValidId(id), id != activeId else { return nil }
      guard let attributes = try? manager.attributesOfItem(atPath: folder.appendingPathComponent(name).path),
        let size = (attributes[.size] as? NSNumber)?.intValue
      else { return nil }
      return LiveCopyEntry(id: id, durationMs: durationMs(forFileSize: size))
    }
  }

  /// Deletes the copy and its json. Unknown ids are ignored.
  static func remove(id: String, in folder: URL) {
    guard isValidId(id) else { return }
    try? FileManager.default.removeItem(at: wavURL(id, in: folder))
    try? FileManager.default.removeItem(at: metaURL(id, in: folder))
  }

  static func writeMeta(_ meta: LiveCopyMeta, in folder: URL) throws {
    try JSONEncoder().encode(meta).write(to: metaURL(meta.id, in: folder), options: .atomic)
  }

  static func readMeta(id: String, in folder: URL) -> LiveCopyMeta? {
    guard isValidId(id), let data = try? Data(contentsOf: metaURL(id, in: folder)) else { return nil }
    return try? JSONDecoder().decode(LiveCopyMeta.self, from: data)
  }

  /// What a kill leaves behind in the live folder, apart from the copy being written: a json with no copy (a kill after
  /// the move), a copy too short to have a header. Removed, and their ids returned.
  @discardableResult
  static func sweep(in folder: URL, excludingActive activeId: () -> String?) -> [String] {
    let manager = FileManager.default
    guard let names = try? manager.contentsOfDirectory(atPath: folder.path) else { return [] }
    var removed = [String]()
    for name in names.sorted() {
      let id: String
      if name.hasSuffix(".json") {
        id = String(name.dropLast(5))
        guard isValidId(id), id != activeId(), !manager.fileExists(atPath: wavURL(id, in: folder).path) else {
          continue
        }
      } else if name.hasSuffix(".wav") {
        id = String(name.dropLast(4))
        guard isValidId(id), id != activeId(),
          let attributes = try? manager.attributesOfItem(atPath: folder.appendingPathComponent(name).path),
          let size = (attributes[.size] as? NSNumber)?.intValue, size < dataOffset
        else { continue }
      } else {
        continue
      }
      remove(id: id, in: folder)
      removed.append(id)
    }
    return removed
  }

  /// Ids whose killed recording's m4a is still in the recordings folder after the copy was moved: a pending stop names
  /// the moved `<id>.wav`, that file is there, and the copy is no longer in the live folder. Only then the m4a is junk;
  /// a pending stop that names the m4a, or a copy still waiting to be moved, leaves it alone.
  static func strayM4aIds(pending: [PendingRef], live: URL, recordings: URL) -> [String] {
    let manager = FileManager.default
    return pending.compactMap { ref -> String? in
      guard isValidId(ref.id), ref.fileUri.hasSuffix("/\(ref.id).wav"),
        manager.fileExists(atPath: recordings.appendingPathComponent("\(ref.id).wav").path),
        !manager.fileExists(atPath: wavURL(ref.id, in: live).path),
        manager.fileExists(atPath: recordings.appendingPathComponent("\(ref.id).m4a").path)
      else { return nil }
      return ref.id
    }
  }

  /// The json, or when it is missing or unreadable what can be told from the copy itself: it was created when the
  /// recording started, and no recording was started from the lock screen then. Nil when the copy isn't there.
  static func metaOrFallback(id: String, in folder: URL, utcOffsetMinutes: Int) -> LiveCopyMeta? {
    if let meta = readMeta(id: id, in: folder) { return meta }
    guard isValidId(id),
      let attributes = try? FileManager.default.attributesOfItem(atPath: wavURL(id, in: folder).path),
      let created = (attributes[.creationDate] as? Date) ?? (attributes[.modificationDate] as? Date)
    else { return nil }
    return LiveCopyMeta(
      id: id, startedAtMs: Int((created.timeIntervalSince1970 * 1000).rounded()),
      utcOffsetMinutes: utcOffsetMinutes, startedFrom: "app")
  }

  /// What is left to do to make the copy `id` a recording. Append the pending stop, move the file, delete the m4a.
  /// A pending stop for this `.wav` while the copy is still in the live folder is a kill between the first two steps:
  /// only the move is left. Any other pending stop with the id (the m4a's), or a copy that isn't there, leaves nothing.
  static func recoverSteps(id: String, liveWavExists: Bool, pending: [PendingRef]) -> [RecoverStep] {
    let withId = pending.filter { $0.id == id }
    if !withId.isEmpty {
      let forWav = withId.contains { $0.fileUri.hasSuffix("/\(id).wav") }
      return forWav && liveWavExists ? [.moveWav] : []
    }
    return liveWavExists ? [.appendPendingStop, .moveWav, .deleteM4a] : []
  }
}
