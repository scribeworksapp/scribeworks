import Foundation
import WidgetKit

/// Writes the lock-screen widget snapshot to `status.json` in the App Group container.
/// The file is protected until first unlock, so the widget reads nothing (and shows its
/// placeholder) before the person unlocks once after a restart. `UserDefaults` is not used
/// because it would hand back stale values then.
///
/// An unchanged snapshot is not written and does not reload the timeline, which keeps WidgetKit's
/// background reload budget for the final "All synced" reload.
enum WidgetWriter {
  static let groupId = "group.app.scribeworks.mobile"
  static let fileName = "status.json"
  static let widgetKind = "ScribeWorksStatus"

  private static let lock = NSLock()
  /// The bytes last written by this process (guarded by `lock`). nil on a cold start.
  private static var lastWritten: Data?

  static func write(_ snapshot: WidgetSnapshot) {
    guard
      let dir = FileManager.default.containerURL(forSecurityApplicationGroupIdentifier: groupId),
      let data = encode(snapshot)
    else { return }
    let url = dir.appendingPathComponent(fileName)

    lock.lock()
    // Cold start: fall back to what the file holds. The file may be unreadable before first unlock; then we write.
    let previous = lastWritten ?? (try? Data(contentsOf: url))
    lock.unlock()
    if previous == data { return }

    do {
      try data.write(to: url, options: [.atomic, .completeFileProtectionUntilFirstUserAuthentication])
      lock.lock()
      lastWritten = data
      lock.unlock()
      WidgetCenter.shared.reloadTimelines(ofKind: widgetKind)
    } catch {
      // A failed write keeps the old file, so the widget keeps showing the last snapshot; the next snapshot tries again.
      NSLog("WidgetWriter: writing %@ failed: %@", fileName, String(describing: error))
    }
  }

  /// Keys are sorted so equal snapshots encode to equal bytes.
  static func encode(_ snapshot: WidgetSnapshot) -> Data? {
    var object: [String: Any] = ["toSync": snapshot.toSync]
    object["lastSyncAt"] = snapshot.lastSyncAt ?? NSNull()
    object["waiting"] = snapshot.waiting ?? NSNull()
    return try? JSONSerialization.data(withJSONObject: object, options: [.sortedKeys])
  }
}
