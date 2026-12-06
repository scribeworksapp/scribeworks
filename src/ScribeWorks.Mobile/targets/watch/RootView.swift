import SwiftUI
import WatchKit

/// The watch app screen (A1 to A6). Observes the link, sends one command per tap and shows the outcome.
struct RootView<L: PhoneLink>: View {
  @ObservedObject var link: L
  @State private var notice: Notice?
  @State private var noticeTask: Task<Void, Never>?
  @State private var confirmingStop = false
  // The recording the Stop dialog was opened for; confirming stops that one, even if another has started since.
  @State private var stopRecordingId = ""
  @State private var pending: PendingSend?
  @State private var pendingTask: Task<Void, Never>?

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
          send(state.phase == "paused" ? "resume" : "pause", recordingId: state.recordingId)
        },
        onBookmark: {
          guard let state = watchState else { return }
          send(
            "bookmark", recordingId: state.recordingId,
            pending: PendingSend(
              kind: .bookmark, recordingId: state.recordingId, bookmarkCount: state.bookmarkCount))
        },
        onStop: {
          guard let state = watchState else { return }
          stopRecordingId = state.recordingId
          confirmingStop = true
        }
      )
      .navigationTitle("ScribeWorks")
      .navigationBarTitleDisplayMode(.inline)
      .tint(WatchColors.signal)
      .confirmationDialog("Stop and save?", isPresented: $confirmingStop, titleVisibility: .visible) {
        Button("Stop and save", role: .destructive) {
          let id = stopRecordingId
          send("stop", recordingId: id, pending: PendingSend(kind: .stop, recordingId: id, bookmarkCount: 0))
        }
        Button("Cancel", role: .cancel) {}
      } message: {
        Text(stopSummary)
      }
      .onChange(of: link.state) { _, newState in
        guard case .connected(let value) = newState else { return }
        let step = SendFeedback.step(pending: pending, state: value)
        pending = step.pending
        if let notice = step.notice { show(notice, seconds: 2) }
      }
    }
  }

  private var stopSummary: String {
    guard let state = watchState else { return "" }
    var elapsed = state.elapsedMs
    if state.phase == "recording" {
      elapsed = SendFeedback.displayElapsedMs(
        elapsedMs: state.elapsedMs, sentAtMs: state.sentAtMs, nowMs: Int64(Date().timeIntervalSince1970 * 1000))
    }
    let bookmarks = WatchText.bookmarks(state.bookmarkCount)
    return bookmarks.isEmpty ? WatchText.time(elapsed) : "\(WatchText.time(elapsed)) · \(bookmarks)"
  }

  // The command carries the recordingId of the state on screen. One send, no retry (D11). A reply only means the
  // phone heard it, so "added" and "Saved" come from the next state (SendFeedback.step); with no matching state in
  // 3 s nothing is shown.
  private func send(_ command: String, recordingId: String, pending newPending: PendingSend? = nil) {
    WKInterfaceDevice.current().play(.click)
    pendingTask?.cancel()
    pending = newPending
    if newPending != nil {
      pendingTask = Task { @MainActor in
        try? await Task.sleep(nanoseconds: 3_000_000_000)
        if !Task.isCancelled { pending = nil }
      }
    }
    Task { @MainActor in
      let result = await link.send(command, recordingId: recordingId)
      if let failure = SendFeedback.notice(after: result) {
        pending = nil
        show(failure, seconds: 3)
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
