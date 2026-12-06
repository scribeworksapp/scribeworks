import SwiftUI
import WidgetKit

/// The Live Activity's Apple Watch Smart Stack (and CarPlay) layout, the `.small` family. Never shows a title, a person
/// or transcript text. CarPlay disables the buttons; status, time and bookmark count still read without them.
struct LockCardSmallView: View {
  let state: LockCardAttributes.ContentState

  var body: some View {
    VStack(alignment: .leading, spacing: 4) {
      HStack(spacing: 6) {
        LockCardMark()
        Text(state.phaseLabel)
          .font(.system(size: 15, weight: .semibold))
          .foregroundStyle(state.isRecording ? LockCardColors.signalText : LockCardColors.inkMuted)
        Spacer(minLength: 4)
        if state.bookmarkCount > 0 && !state.isSaved {
          Label("\(state.bookmarkCount)", systemImage: "bookmark")
            .font(.system(size: 13)).foregroundStyle(LockCardColors.inkMuted)
            .accessibilityLabel(
              state.bookmarkCount == 1 ? "1 bookmark" : "\(state.bookmarkCount) bookmarks")
        }
      }
      LockCardTimer(state: state, size: 28)
      if !state.isSaved {
        if #available(iOS 17.0, *) {
          LockCardSmallButtons(state: state)
        }
      }
    }
    .padding(.horizontal, 4)
  }
}

@available(iOS 17.0, *)
private struct SmallButton: View {
  let symbol: String
  let label: String
  let filled: Bool

  var body: some View {
    Image(systemName: symbol)
      .font(.system(size: 14, weight: .semibold))
      .foregroundStyle(filled ? LockCardColors.signalInk : LockCardColors.ink)
      .frame(maxWidth: .infinity, minHeight: 30)
      .background(Capsule().fill(filled ? LockCardColors.signal : LockCardColors.button))
      .accessibilityLabel(label)
  }
}

@available(iOS 17.0, *)
private struct LockCardSmallButtons: View {
  let state: LockCardAttributes.ContentState

  var body: some View {
    HStack(spacing: 6) {
      if state.isPaused {
        Button(intent: LockCardResumeIntent()) {
          SmallButton(symbol: "mic.fill", label: "Resume", filled: false)
        }
      } else {
        Button(intent: LockCardPauseIntent()) {
          SmallButton(symbol: "pause.fill", label: "Pause", filled: false)
        }
      }
      Button(intent: LockCardBookmarkIntent()) {
        SmallButton(symbol: "bookmark", label: "Bookmark", filled: false)
      }
      Button(intent: LockCardStopIntent()) {
        SmallButton(symbol: "stop.fill", label: "Stop", filled: true)
      }
    }
    .buttonStyle(.plain)
  }
}

/// Lock Screen content that picks the layout by activity family. The environment value needs iOS 18.
@available(iOS 18.0, *)
struct LockCardFamilyContent: View {
  @Environment(\.activityFamily) private var family
  let state: LockCardAttributes.ContentState

  var body: some View {
    switch family {
    case .small:
      LockCardSmallView(state: state)
    default:
      LockCardContent(state: state)
    }
  }
}

#Preview("Small, recording") {
  LockCardSmallView(
    state: .init(
      phase: "recording", timerStart: Date().addingTimeInterval(-2052), pausedElapsedSeconds: nil,
      bookmarkCount: 2)
  )
  .padding(8)
  .background(LockCardColors.panel)
  .frame(width: 180)
}

#Preview("Small, paused") {
  LockCardSmallView(
    state: .init(
      phase: "paused", timerStart: Date().addingTimeInterval(-2052), pausedElapsedSeconds: 2052,
      bookmarkCount: 2)
  )
  .padding(8)
  .background(LockCardColors.panel)
  .frame(width: 180)
}

#Preview("Small, saved") {
  LockCardSmallView(
    state: .init(
      phase: "saved", timerStart: Date().addingTimeInterval(-2052), pausedElapsedSeconds: 2052,
      bookmarkCount: 2)
  )
  .padding(8)
  .background(LockCardColors.panel)
  .frame(width: 180)
}
