import SwiftUI
import WidgetKit

/// What the app wrote to `status.json` (C1 `WidgetSnapshot`). Counts and a time only.
struct StatusSnapshot: Decodable {
  let toSync: Int
  let lastSyncAt: Date?
  /// Why the sync waits (wifi, network, charging, signIn, approval, later), or nil. An older file has no key.
  let waiting: String?

  enum CodingKeys: String, CodingKey { case toSync, lastSyncAt, waiting }

  init(from decoder: Decoder) throws {
    let c = try decoder.container(keyedBy: CodingKeys.self)
    toSync = try c.decode(Int.self, forKey: .toSync)
    waiting = try c.decodeIfPresent(String.self, forKey: .waiting)
    guard let text = try c.decodeIfPresent(String.self, forKey: .lastSyncAt) else {
      lastSyncAt = nil
      return
    }
    let plain = ISO8601DateFormatter()
    let fractional = ISO8601DateFormatter()
    fractional.formatOptions = [.withInternetDateTime, .withFractionalSeconds]
    lastSyncAt = plain.date(from: text) ?? fractional.date(from: text)
  }
}

/// The headline for a waiting sync (SCR-560 I4). Symbols are all available before iOS 16.4.
enum WaitingReason: String {
  case wifi, network, charging, signIn, approval, later

  var headline: String {
    switch self {
    case .wifi: return "Wi-Fi wait"
    case .network: return "Can't reach server"
    case .charging: return "Needs charging"
    case .signIn: return "Sign in to upload"
    case .approval: return "Waiting for approval"
    case .later: return "Paused"
    }
  }

  var symbol: String {
    switch self {
    case .wifi: return "wifi"
    case .network: return "wifi.exclamationmark"
    case .charging: return "battery.25"
    case .signIn: return "person.crop.circle.badge.exclamationmark"
    case .approval: return "hourglass"
    case .later: return "pause.circle"
    }
  }
}

struct StatusEntry: TimelineEntry {
  let date: Date
  /// nil when the file is missing or unreadable, for example before the first unlock.
  let snapshot: StatusSnapshot?
}

struct StatusProvider: TimelineProvider {
  private static let groupId = "group.app.scribeworks.mobile"

  func placeholder(in context: Context) -> StatusEntry { StatusEntry(date: Date(), snapshot: nil) }

  func getSnapshot(in context: Context, completion: @escaping (StatusEntry) -> Void) {
    completion(StatusEntry(date: Date(), snapshot: Self.read()))
  }

  func getTimeline(in context: Context, completion: @escaping (Timeline<StatusEntry>) -> Void) {
    // The app reloads the timeline after every write, so one entry is enough.
    completion(Timeline(entries: [StatusEntry(date: Date(), snapshot: Self.read())], policy: .never))
  }

  static func read() -> StatusSnapshot? {
    guard
      let dir = FileManager.default.containerURL(forSecurityApplicationGroupIdentifier: groupId),
      let data = try? Data(contentsOf: dir.appendingPathComponent("status.json"))
    else { return nil }
    return try? JSONDecoder().decode(StatusSnapshot.self, from: data)
  }
}

struct StatusWidgetView: View {
  @Environment(\.widgetFamily) private var family
  let entry: StatusEntry

  var body: some View {
    Group {
      switch family {
      case .accessoryCircular: circular
      default: rectangular
      }
    }
    .widgetURL(URL(string: "scribeworks://"))
    .statusBackground()
  }

  private var rectangular: some View {
    VStack(alignment: .leading, spacing: 2) {
      if let s = entry.snapshot {
        if s.toSync > 0 {
          if let reason = s.waiting.flatMap(WaitingReason.init(rawValue:)) {
            Label(reason.headline, systemImage: reason.symbol).font(.headline)
          } else {
            Label("ScribeWorks", systemImage: "arrow.triangle.2.circlepath").font(.headline)
          }
          detail(Text("\(s.toSync) to sync"), s.lastSyncAt)
        } else {
          Label("All synced", systemImage: "checkmark").font(.headline)
          if let at = s.lastSyncAt {
            Text("ScribeWorks · \(Text(at, style: .time))").font(.caption)
          } else {
            Text("ScribeWorks").font(.caption)
          }
        }
      } else {
        Label("ScribeWorks", systemImage: "lock").font(.headline)
        Text("Unlock once to see status").font(.caption)
      }
    }
    .frame(maxWidth: .infinity, alignment: .leading)
  }

  @ViewBuilder
  private func detail(_ count: Text, _ at: Date?) -> some View {
    if let at = at {
      Text("\(count) · synced \(Text(at, style: .time))").font(.caption)
    } else {
      count.font(.caption)
    }
  }

  private var circular: some View {
    ZStack {
      AccessoryWidgetBackground()
      VStack(spacing: 0) {
        if let s = entry.snapshot {
          if s.toSync > 0 {
            Text("\(s.toSync)").font(.title2.bold())
            Text("to sync").font(.system(size: 10))
          } else {
            Image(systemName: "checkmark").font(.title3.bold())
            Text("synced").font(.system(size: 10))
          }
        } else {
          Text("–").font(.title2.bold())
          Text("locked").font(.system(size: 10))
        }
      }
    }
  }
}

private extension View {
  @ViewBuilder
  func statusBackground() -> some View {
    if #available(iOS 17.0, *) {
      self.containerBackground(.clear, for: .widget)
    } else {
      self
    }
  }
}

struct StatusWidget: Widget {
  var body: some WidgetConfiguration {
    StaticConfiguration(kind: "ScribeWorksStatus", provider: StatusProvider()) { entry in
      StatusWidgetView(entry: entry)
    }
    .configurationDisplayName("Sync status")
    .description("How many recordings wait to sync, and when it last did.")
    .supportedFamilies([.accessoryRectangular, .accessoryCircular])
  }
}
