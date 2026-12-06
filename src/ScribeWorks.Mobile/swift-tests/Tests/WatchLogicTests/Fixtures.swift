import Foundation

/// The goldens the Android, Wear and iPhone codecs all read: modules/lock-card/fixtures.
enum Fixtures {
  static func data(_ name: String, file: String = #filePath) throws -> Data {
    var url = URL(fileURLWithPath: file)
    // Fixtures.swift -> WatchLogicTests -> Tests -> swift-tests -> ScribeWorks.Mobile
    for _ in 0..<4 { url.deleteLastPathComponent() }
    return try Data(contentsOf: url.appendingPathComponent("modules/lock-card/fixtures/\(name)"))
  }

  /// The golden's elements, one JSON object each.
  static func elements(_ name: String) throws -> [Data] {
    let array = try JSONSerialization.jsonObject(with: data(name)) as! [[String: Any]]
    return try array.map { try JSONSerialization.data(withJSONObject: $0) }
  }
}
