import ActivityKit
import SwiftUI
import WidgetKit

struct LockCardLiveActivity: Widget {
  var body: some WidgetConfiguration {
    ActivityConfiguration(for: LockCardAttributes.self) { context in
      // TODO: the Lock Screen card (timer, Pause, Bookmark, Stop).
      Text(context.state.phase)
        .padding()
    } dynamicIsland: { context in
      DynamicIsland {
        DynamicIslandExpandedRegion(.center) {
          // TODO: the expanded Dynamic Island.
          Text(context.state.phase)
        }
      } compactLeading: {
        Text("Rec")
      } compactTrailing: {
        Text("\(context.state.bookmarkCount)")
      } minimal: {
        Text("Rec")
      }
    }
  }
}
