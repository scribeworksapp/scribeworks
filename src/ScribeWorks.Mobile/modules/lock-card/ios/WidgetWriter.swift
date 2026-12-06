import Foundation
import WidgetKit

/// Writes the lock-screen widget snapshot to `status.json` in the App Group container.
/// The file is protected until first unlock, so the widget reads nothing (and shows its
/// placeholder) before the person unlocks once after a restart. `UserDefaults` is not used
/// because it would hand back stale values then.
enum WidgetWriter {
  static let groupId = "group.app.scribeworks.mobile"
  static let fileName = "status.json"
  static let widgetKind = "ScribeWorksStatus"

  static func write(_ snapshot: WidgetSnapshot) {
    guard
      let dir = FileManager.default.containerURL(forSecurityApplicationGroupIdentifier: groupId),
      let data = encode(snapshot)
    else { return }
    do {
      try data.write(to: dir.appendingPathComponent(fileName), options: [.atomic, .completeFileProtectionUntilFirstUserAuthentication])
      WidgetCenter.shared.reloadTimelines(ofKind: widgetKind)
    } catch {
      // The widget keeps its placeholder; the next snapshot tries again.
    }
  }

  static func encode(_ snapshot: WidgetSnapshot) -> Data? {
    var object: [String: Any] = ["toSync": snapshot.toSync]
    object["lastSyncAt"] = snapshot.lastSyncAt ?? NSNull()
    return try? JSONSerialization.data(withJSONObject: object)
  }
}
