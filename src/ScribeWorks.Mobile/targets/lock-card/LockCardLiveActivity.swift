import ActivityKit
import SwiftUI
import WidgetKit

/// The Lock Screen card, which on iOS 18 also picks the `.small` layout when the system asks for that family.
struct LockCardLockScreen: View {
  let state: LockCardAttributes.ContentState

  var body: some View {
    if #available(iOS 18.0, *) {
      LockCardFamilyContent(state: state)
    } else {
      LockCardContent(state: state)
    }
  }
}

/// Shared by both widgets, so the two configurations can't drift apart.
private func lockCardConfiguration() -> some WidgetConfiguration {
  ActivityConfiguration(for: LockCardAttributes.self) { context in
    LockCardLockScreen(state: context.state)
      .activityBackgroundTint(LockCardColors.panel)
      .activitySystemActionForegroundColor(LockCardColors.ink)
  } dynamicIsland: { context in
    DynamicIsland {
      DynamicIslandExpandedRegion(.center) {
        LockCardContent(state: context.state, padded: false)
      }
    } compactLeading: {
      Circle().fill(context.state.isRecording ? LockCardColors.signal : LockCardColors.inkMuted)
        .frame(width: 10, height: 10)
    } compactTrailing: {
      LockCardTimer(state: context.state, size: 14)
        .frame(width: 56, alignment: .trailing)
    } minimal: {
      Circle().fill(context.state.isRecording ? LockCardColors.signal : LockCardColors.inkMuted)
        .frame(width: 10, height: 10)
    }
  }
}

struct LockCardLiveActivity: Widget {
  var body: some WidgetConfiguration {
    lockCardConfiguration()
  }
}

/// The same Live Activity with the Apple Watch Smart Stack layout added. `.supplementalActivityFamilies` needs iOS 18
/// and can't be guarded in place, so the bundle picks this widget on iOS 18 and `LockCardLiveActivity` before.
@available(iOS 18.0, *)
struct LockCardLiveActivitySmall: Widget {
  var body: some WidgetConfiguration {
    lockCardConfiguration().supplementalActivityFamilies([.small])
  }
}
