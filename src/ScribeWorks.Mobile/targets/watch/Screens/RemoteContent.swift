import SwiftUI

/// The watch screen for one `LinkState`. Stateless: `RootView` owns the link, the notice and the confirm.
struct RemoteContent: View {
  let state: LinkState
  let notice: Notice?
  /// The C1 timer base, fixed when the state arrived (see `FeedbackState.timerStartMs`).
  var timerStartMs: Int64? = nil
  let onPauseResume: () -> Void
  let onBookmark: () -> Void
  let onStop: () -> Void

  private var watchState: WatchState? {
    if case .connected(let value) = state { return value }
    return nil
  }

  private var isActive: Bool {
    guard let watchState else { return false }
    return watchState.phase == "recording" || watchState.phase == "paused"
  }

  var body: some View {
    if watchState != nil, !isActive {
      idle(notice: notice)
    } else {
      controls(watchState)
    }
  }

  // A5 (and "Saved" for 2 s after a stop). D3: no start button.
  private func idle(notice: Notice?) -> some View {
    VStack(spacing: 6) {
      Image(systemName: notice == .saved ? "checkmark.circle.fill" : "mic.circle.fill")
        .font(.system(size: 36))
        .foregroundStyle(notice == .saved ? WatchColors.success : WatchColors.signal)
        .accessibilityHidden(true)
      Text(notice == .saved ? "Saved" : "Not recording")
        .font(.headline)
        .foregroundStyle(WatchColors.ink)
        .minimumScaleFactor(0.7)
      if notice == .couldntReach {
        Text("Couldn't reach your iPhone")
          .font(.footnote)
          .foregroundStyle(WatchColors.signal)
          .minimumScaleFactor(0.7)
      }
      Label("Start on your iPhone", systemImage: "iphone")
        .font(.footnote)
        .foregroundStyle(WatchColors.inkMuted)
        .minimumScaleFactor(0.7)
    }
    .multilineTextAlignment(.center)
    .frame(maxWidth: .infinity, maxHeight: .infinity)
  }

  // A1, A2, A4, A6.
  private func controls(_ watchState: WatchState?) -> some View {
    let connected = watchState != nil
    return VStack(spacing: 4) {
      header(watchState)
      time(watchState)
      subtitle(watchState)
      Spacer(minLength: 0)
      HStack(spacing: 8) {
        RoundButton(
          systemImage: watchState?.phase == "paused" ? "mic.fill" : "pause.fill",
          label: watchState?.phase == "paused" ? "Resume" : "Pause",
          style: .plain, enabled: connected, action: onPauseResume)
        RoundButton(
          systemImage: bookmarkAdded ? "bookmark.fill" : "bookmark",
          label: "Bookmark", style: bookmarkAdded ? .success : .plain, enabled: connected,
          action: onBookmark)
        RoundButton(
          systemImage: "stop.fill", label: "Stop", style: .signal, enabled: connected,
          action: onStop)
      }
    }
    .frame(maxWidth: .infinity, maxHeight: .infinity)
  }

  private var bookmarkAdded: Bool {
    if case .bookmarkAdded = notice { return true }
    return false
  }

  @ViewBuilder private func header(_ watchState: WatchState?) -> some View {
    if let watchState {
      HStack(spacing: 5) {
        if watchState.phase == "recording" {
          Circle().fill(WatchColors.signal).frame(width: 8, height: 8).accessibilityHidden(true)
        }
        Text(WatchText.title(watchState))
          .font(.system(.footnote, weight: .bold))
          .foregroundStyle(watchState.phase == "recording" ? WatchColors.signal : WatchColors.inkMuted)
      }
    } else {
      Label("iPhone not connected", systemImage: "iphone.slash")
        .font(.system(.footnote, weight: .bold))
        .foregroundStyle(WatchColors.inkMuted)
        .minimumScaleFactor(0.7)
        .lineLimit(1)
    }
  }

  // While recording the watch counts from the C1 timer base; paused is static; not connected is dashes (the watch
  // can't know about a pause it didn't see).
  @ViewBuilder private func time(_ watchState: WatchState?) -> some View {
    Group {
      if let watchState, watchState.phase == "recording", let timerStartMs {
        let start = Date(timeIntervalSince1970: Double(timerStartMs) / 1000)
        Text(timerInterval: start...Date.distantFuture, pauseTime: nil, countsDown: false)
      } else if let watchState {
        Text(WatchText.time(watchState.elapsedMs))
      } else {
        Text("--:--").foregroundStyle(WatchColors.inkMuted.opacity(0.5))
      }
    }
    .font(.system(size: 40, weight: .semibold, design: .rounded))
    .monospacedDigit()
    .foregroundStyle(WatchColors.ink)
    .minimumScaleFactor(0.5)
    .lineLimit(1)
    .multilineTextAlignment(.center)
  }

  @ViewBuilder private func subtitle(_ watchState: WatchState?) -> some View {
    Group {
      if notice == .couldntReach {
        Text("Couldn't reach your iPhone").foregroundStyle(WatchColors.signal)
      } else if case .bookmarkAdded(let number) = notice {
        Label("Bookmark \(number) added", systemImage: "checkmark")
          .foregroundStyle(WatchColors.success)
      } else if let watchState {
        let text = WatchText.bookmarks(watchState.bookmarkCount)
        if !text.isEmpty {
          Label(text, systemImage: "bookmark").foregroundStyle(WatchColors.inkMuted)
        } else {
          Text(" ")
        }
      } else {
        Text("Controls are off").foregroundStyle(WatchColors.inkMuted)
      }
    }
    .font(.footnote)
    .minimumScaleFactor(0.7)
    .lineLimit(1)
  }
}

private struct RoundButton: View {
  enum Style { case plain, signal, success }
  let systemImage: String
  let label: String
  let style: Style
  let enabled: Bool
  let action: () -> Void

  var body: some View {
    Button(action: action) {
      Image(systemName: systemImage)
        .font(.system(size: 18, weight: .semibold))
        .foregroundStyle(style == .signal ? WatchColors.signalInk : WatchColors.ink)
        .frame(maxWidth: .infinity, minHeight: 50, maxHeight: 50)
        .background(style == .signal ? WatchColors.signal : WatchColors.button, in: Circle())
        .overlay(Circle().strokeBorder(style == .success ? WatchColors.success : .clear, lineWidth: 2))
    }
    .buttonStyle(.plain)
    .disabled(!enabled)
    .opacity(enabled ? 1 : 0.35)
    .accessibilityLabel(label)
  }
}

#if DEBUG
  private func remoteContentPreview(_ state: LinkState, _ notice: Notice? = nil) -> some View {
    var start: Int64?
    if case .connected(let value) = state, value.phase == "recording" {
      start = SendFeedback.timerStartMs(
        elapsedMs: value.elapsedMs, sentAtMs: value.sentAtMs, nowMs: Int64(Date().timeIntervalSince1970 * 1000))
    }
    return RemoteContent(
      state: state, notice: notice, timerStartMs: start, onPauseResume: {}, onBookmark: {}, onStop: {}
    )
  }
  private let running = WatchState(
    phase: "recording", recordingId: "r1", elapsedMs: 2_052_000,
    sentAtMs: Int64(Date().timeIntervalSince1970 * 1000), bookmarkCount: 2)

  #Preview("A1 recording") { remoteContentPreview(.connected(running)) }
  #Preview("A2 paused") {
    remoteContentPreview(
      .connected(
        WatchState(
          phase: "paused", recordingId: "r1", elapsedMs: 2_052_000, sentAtMs: 0, bookmarkCount: 2)))
  }
  #Preview("A4 bookmark added") { remoteContentPreview(.connected(running), .bookmarkAdded(3)) }
  #Preview("A5 not recording") {
    remoteContentPreview(
      .connected(WatchState(phase: "idle", recordingId: "", elapsedMs: 0, sentAtMs: 0, bookmarkCount: 0)))
  }
  #Preview("Couldn't reach, idle") {
    remoteContentPreview(
      .connected(WatchState(phase: "idle", recordingId: "", elapsedMs: 0, sentAtMs: 0, bookmarkCount: 0)),
      .couldntReach)
  }
  #Preview("Saved") {
    remoteContentPreview(
      .connected(WatchState(phase: "idle", recordingId: "", elapsedMs: 0, sentAtMs: 0, bookmarkCount: 0)),
      .saved)
  }
  #Preview("A6a not connected") { remoteContentPreview(.notConnected) }
  #Preview("A6b couldn't reach") { remoteContentPreview(.connected(running), .couldntReach) }
  #Preview("Large type") {
    remoteContentPreview(.connected(running)).dynamicTypeSize(.xxxLarge)
  }
#endif
