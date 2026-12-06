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

extension WidgetConfiguration {
  /// Adds the Apple Watch Smart Stack layout on iOS 18+; earlier systems keep the default families.
  func withSmartStackFamily() -> some WidgetConfiguration {
    if #available(iOS 18.0, *) {
      return supplementalActivityFamilies([.small])
    } else {
      return self
    }
  }
}

struct LockCardLiveActivity: Widget {
  var body: some WidgetConfiguration {
    lockCardConfiguration().withSmartStackFamily()
  }
}
