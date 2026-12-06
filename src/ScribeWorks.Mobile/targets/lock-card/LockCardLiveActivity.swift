import ActivityKit
import SwiftUI
import WidgetKit

struct LockCardLiveActivity: Widget {
  var body: some WidgetConfiguration {
    ActivityConfiguration(for: LockCardAttributes.self) { context in
      LockCardContent(state: context.state)
        .activityBackgroundTint(LockCardColors.panel)
        .activitySystemActionForegroundColor(LockCardColors.ink)
    } dynamicIsland: { context in
      DynamicIsland {
        DynamicIslandExpandedRegion(.center) {
          LockCardContent(state: context.state)
        }
      } compactLeading: {
        Circle().fill(context.state.isPaused ? LockCardColors.inkMuted : LockCardColors.signal)
          .frame(width: 10, height: 10)
      } compactTrailing: {
        LockCardTimer(state: context.state, size: 14)
          .frame(width: 56, alignment: .trailing)
      } minimal: {
        Circle().fill(context.state.isPaused ? LockCardColors.inkMuted : LockCardColors.signal)
          .frame(width: 10, height: 10)
      }
    }
  }
}
