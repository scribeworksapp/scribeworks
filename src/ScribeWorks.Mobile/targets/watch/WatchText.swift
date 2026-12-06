import Foundation

/// The words and numbers the watch shows. Never a title, a person or transcript text.
enum WatchText {
  static func title(_ state: WatchState) -> String {
    switch state.phase {
    case "recording": return "Recording"
    case "paused": return "Paused"
    default: return "Not recording"
    }
  }

  /// "0:42", "12:34", "1:02:03".
  static func time(_ ms: Int64) -> String {
    let total = max(0, ms) / 1000
    let hours = total / 3600
    let minutes = (total % 3600) / 60
    let seconds = total % 60
    if hours > 0 {
      return "\(hours):" + pad(minutes) + ":" + pad(seconds)
    }
    return "\(minutes):" + pad(seconds)
  }

  /// "1 bookmark", "2 bookmarks", "" for none.
  static func bookmarks(_ count: Int) -> String {
    switch count {
    case ..<1: return ""
    case 1: return "1 bookmark"
    default: return "\(count) bookmarks"
    }
  }

  private static func pad(_ value: Int64) -> String {
    value < 10 ? "0\(value)" : "\(value)"
  }
}
