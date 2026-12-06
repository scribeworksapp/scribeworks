import SwiftUI
import UIKit
import WidgetKit

// Palette from design/brand/tokens.json, light and dark.
private func brand(_ light: UInt32, _ dark: UInt32) -> Color {
  Color(
    UIColor { traits in
      let hex = traits.userInterfaceStyle == .dark ? dark : light
      return UIColor(
        red: CGFloat((hex >> 16) & 0xff) / 255, green: CGFloat((hex >> 8) & 0xff) / 255,
        blue: CGFloat(hex & 0xff) / 255, alpha: 1)
    })
}

enum LockCardColors {
  // Light is 0xf2f0ed, not tokens.json's #ffffff: the round buttons use `button` (0xfaf7f2), which on white would
  // barely show, so the card sits on a slightly darker panel. Dark matches the token.
  static let panel = brand(0xf2f0ed, 0x1e1a17)
  static let ink = brand(0x1d1a17, 0xf3eee7)
  static let inkMuted = brand(0x6b635a, 0xa89f95)
  static let button = brand(0xfaf7f2, 0x151210)
  static let signal = brand(0xc8401e, 0xf0643f)
  static let signalInk = brand(0xffffff, 0x1a0d08)
  static let signalText = brand(0xb23517, 0xf47a58)
  static let signalSoft = brand(0xfbe7df, 0x3a211a)
}

extension LockCardAttributes.ContentState {
  var isPaused: Bool { phase == "paused" }
  var isSaved: Bool { phase == "saved" }
  var isRecording: Bool { phase == "recording" }

  var phaseLabel: String {
    switch phase {
    case "paused": return "Paused"
    case "saved": return "Saved"
    default: return "Recording"
    }
  }

  /// The time keeps ticking by itself while recording; paused and saved freeze it.
  var frozenAt: Date? {
    guard phase != "recording", let seconds = pausedElapsedSeconds else { return nil }
    return timerStart.addingTimeInterval(seconds)
  }
}

struct LockCardTimer: View {
  let state: LockCardAttributes.ContentState
  var size: CGFloat = 34

  var body: some View {
    Text(
      timerInterval: state.timerStart...Date.distantFuture, pauseTime: state.frozenAt,
      countsDown: false
    )
    .font(.system(size: size, weight: .semibold, design: .monospaced))
    .foregroundStyle(LockCardColors.ink)
    .lineLimit(1)
    .minimumScaleFactor(0.6)
  }
}

struct LockCardPill: View {
  let state: LockCardAttributes.ContentState

  var body: some View {
    HStack(spacing: 5) {
      if state.isRecording {
        Circle().fill(LockCardColors.signalText).frame(width: 6, height: 6)
      }
      Text(state.phaseLabel).font(.system(size: 14, weight: .semibold))
    }
    .foregroundStyle(state.isRecording ? LockCardColors.signalText : LockCardColors.inkMuted)
    .padding(.horizontal, 10)
    .padding(.vertical, 3)
    .background(Capsule().fill(state.isRecording ? LockCardColors.signalSoft : LockCardColors.button))
  }
}

struct LockCardMark: View {
  var body: some View {
    RoundedRectangle(cornerRadius: 6, style: .continuous)
      .fill(LockCardColors.signal)
      .frame(width: 22, height: 22)
      .overlay(
        Text("S").font(.system(size: 15, weight: .bold, design: .serif))
          .foregroundStyle(LockCardColors.signalInk))
  }
}

private struct RoundButton: View {
  let symbol: String
  let label: String
  let filled: Bool

  var body: some View {
    Image(systemName: symbol)
      .font(.system(size: 18, weight: .semibold))
      .foregroundStyle(filled ? LockCardColors.signalInk : LockCardColors.ink)
      .frame(width: 44, height: 44)
      .background(Circle().fill(filled ? LockCardColors.signal : LockCardColors.button))
      .accessibilityLabel(label)
  }
}

@available(iOS 17.0, *)
private struct LockCardButtons: View {
  let state: LockCardAttributes.ContentState

  var body: some View {
    HStack(spacing: 10) {
      if state.isPaused {
        Button(intent: LockCardResumeIntent()) {
          RoundButton(symbol: "play.fill", label: "Resume", filled: false)
        }
      } else {
        Button(intent: LockCardPauseIntent()) {
          RoundButton(symbol: "pause.fill", label: "Pause", filled: false)
        }
      }
      Button(intent: LockCardBookmarkIntent()) {
        RoundButton(symbol: "bookmark", label: "Bookmark", filled: false)
      }
      Button(intent: LockCardStopIntent()) {
        RoundButton(symbol: "stop.fill", label: "Stop", filled: true)
      }
    }
    .buttonStyle(.plain)
  }
}

/// The Lock Screen card, also the expanded Dynamic Island. Never shows a title, a person or transcript text.
struct LockCardContent: View {
  let state: LockCardAttributes.ContentState
  /// The Lock Screen card needs its own padding; the expanded Dynamic Island already has the system's.
  var padded = true

  var body: some View {
    VStack(alignment: .leading, spacing: 8) {
      HStack(spacing: 8) {
        LockCardMark()
        Text("ScribeWorks").font(.system(size: 15)).foregroundStyle(LockCardColors.inkMuted)
      }
      if state.isSaved {
        HStack(alignment: .center) {
          VStack(alignment: .leading, spacing: 4) {
            LockCardPill(state: state)
            Text("Saved · syncs when you open ScribeWorks")
              .font(.system(size: 14)).foregroundStyle(LockCardColors.inkMuted)
          }
          Spacer(minLength: 8)
          LockCardTimer(state: state, size: 26)
        }
      } else {
        HStack(alignment: .bottom) {
          VStack(alignment: .leading, spacing: 4) {
            LockCardPill(state: state)
            LockCardTimer(state: state)
            if state.bookmarkCount > 0 {
              Label(
                state.bookmarkCount == 1 ? "1 bookmark" : "\(state.bookmarkCount) bookmarks",
                systemImage: "bookmark.fill"
              )
              .font(.system(size: 13)).foregroundStyle(LockCardColors.inkMuted)
            }
          }
          Spacer(minLength: 8)
          if #available(iOS 17.0, *) {
            LockCardButtons(state: state)
          }
        }
      }
    }
    .padding(.horizontal, padded ? 16 : 0)
    .padding(.vertical, padded ? 12 : 0)
  }
}

#Preview("Recording") {
  LockCardContent(
    state: .init(
      phase: "recording", timerStart: Date().addingTimeInterval(-2052), pausedElapsedSeconds: nil,
      bookmarkCount: 0)
  )
  .background(LockCardColors.panel)
}

#Preview("Paused, 2 bookmarks") {
  LockCardContent(
    state: .init(
      phase: "paused", timerStart: Date().addingTimeInterval(-2052), pausedElapsedSeconds: 1800,
      bookmarkCount: 2)
  )
  .background(LockCardColors.panel)
}

#Preview("Saved, dark") {
  LockCardContent(
    state: .init(
      phase: "saved", timerStart: Date().addingTimeInterval(-2052), pausedElapsedSeconds: 1900,
      bookmarkCount: 2)
  )
  .background(LockCardColors.panel)
  .preferredColorScheme(.dark)
}
