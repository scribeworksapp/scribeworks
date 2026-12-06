import SwiftUI
import WatchKit

/// The watch app screen (A1 to A6). Observes the link, sends one command per tap and shows the outcome.
struct RootView<L: PhoneLink>: View {
  @ObservedObject var link: L
  @State private var notice: Notice?
  @State private var noticeTask: Task<Void, Never>?
  @State private var confirmingStop = false

  private var watchState: WatchState? {
    if case .connected(let value) = link.state { return value }
    return nil
  }

  var body: some View {
    NavigationStack {
      RemoteContent(
        state: link.state, notice: notice,
        onPauseResume: {
          guard let state = watchState else { return }
          send(state.phase == "paused" ? "resume" : "pause", state: state)
        },
        onBookmark: {
          guard let state = watchState else { return }
          send("bookmark", state: state, onSent: .bookmarkAdded(state.bookmarkCount + 1))
        },
        onStop: { confirmingStop = true }
      )
      .navigationTitle("ScribeWorks")
      .navigationBarTitleDisplayMode(.inline)
      .tint(WatchColors.signal)
      .confirmationDialog("Stop and save?", isPresented: $confirmingStop, titleVisibility: .visible) {
        Button("Stop and save", role: .destructive) {
          guard let state = watchState else { return }
          send("stop", state: state, onSent: .saved)
        }
        Button("Cancel", role: .cancel) {}
      } message: {
        Text(stopSummary)
      }
    }
  }

  private var stopSummary: String {
    guard let state = watchState else { return "" }
    var elapsed = state.elapsedMs
    if state.phase == "recording" {
      elapsed += Int64(Date().timeIntervalSince1970 * 1000) - state.sentAtMs
    }
    let bookmarks = WatchText.bookmarks(state.bookmarkCount)
    return bookmarks.isEmpty ? WatchText.time(elapsed) : "\(WatchText.time(elapsed)) · \(bookmarks)"
  }

  // The command carries the recordingId of the state on screen. One send, no retry (D11).
  private func send(_ command: String, state: WatchState, onSent: Notice? = nil) {
    WKInterfaceDevice.current().play(.click)
    Task { @MainActor in
      let result = await link.send(command, recordingId: state.recordingId)
      switch result {
      case .sent:
        if let onSent { show(onSent, seconds: 2) }
      case .failed, .notConnected:
        show(.couldntReach, seconds: 3)
      }
    }
  }

  private func show(_ value: Notice, seconds: UInt64) {
    noticeTask?.cancel()
    notice = value
    noticeTask = Task { @MainActor in
      try? await Task.sleep(nanoseconds: seconds * 1_000_000_000)
      if !Task.isCancelled { notice = nil }
    }
  }
}

#if DEBUG
  #Preview("A1 recording, sends ok") {
    RootView(
      link: FakePhoneLink(
        state: .connected(
          WatchState(
            phase: "recording", recordingId: "r1", elapsedMs: 2_052_000,
            sentAtMs: Int64(Date().timeIntervalSince1970 * 1000), bookmarkCount: 2))))
  }
  #Preview("A6b send fails") {
    RootView(
      link: FakePhoneLink(
        state: .connected(
          WatchState(
            phase: "recording", recordingId: "r1", elapsedMs: 2_052_000,
            sentAtMs: Int64(Date().timeIntervalSince1970 * 1000), bookmarkCount: 2)),
        result: .failed))
  }
#endif
