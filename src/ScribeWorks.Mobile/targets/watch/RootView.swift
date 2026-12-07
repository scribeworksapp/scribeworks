import SwiftUI
import WatchKit

/// The watch app screen (A1 to A6). Observes the link, sends one command per tap and shows the outcome.
struct RootView<L: PhoneLink>: View {
  @ObservedObject var link: L
  // All feedback decisions live in the reducer (SendFeedback.reduce); this view only runs timers, the haptic and
  // the link calls.
  @State private var feedback = FeedbackState()
  @State private var confirmingStop = false
  @State private var nextId = 0

  private var watchState: WatchState? {
    if case .connected(let value) = link.state { return value }
    return nil
  }

  var body: some View {
    NavigationStack {
      RemoteContent(
        state: link.state, notice: feedback.notice, timerStartMs: feedback.timerStartMs,
        onPauseResume: {
          guard let state = watchState else { return }
          send(state.phase == "paused" ? "resume" : "pause", state: state)
        },
        onBookmark: {
          guard let state = watchState else { return }
          send("bookmark", state: state)
        },
        onStop: {
          guard let state = watchState else { return }
          apply(.stopConfirmOpened(recordingId: state.recordingId))
          confirmingStop = true
        }
      )
      .navigationTitle("ScribeWorks")
      .navigationBarTitleDisplayMode(.inline)
      .tint(WatchColors.signal)
      .confirmationDialog("Stop and save?", isPresented: $confirmingStop, titleVisibility: .visible) {
        Button("Stop and save", role: .destructive) {
          if case .sendStop(let id)? = apply(.stopConfirmed) {
            send("stop", recordingId: id, bookmarkCount: watchState?.bookmarkCount ?? 0)
          }
        }
        Button("Cancel", role: .cancel) {}
      } message: {
        Text(stopSummary)
      }
      .onChange(of: link.state, initial: true) { _, newState in
        guard case .connected(let value) = newState else { return }
        apply(.phoneState(value, nowMs: Int64(Date().timeIntervalSince1970 * 1000)))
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

  /// Runs one event through the reducer and starts the notice timer when it showed a new notice.
  @discardableResult private func apply(_ event: FeedbackEvent) -> FeedbackEffect? {
    let before = feedback.noticeSeq
    let (next, effect) = SendFeedback.reduce(feedback, event)
    feedback = next
    if next.noticeSeq != before, let notice = next.notice {
      let seq = next.noticeSeq
      let seconds: UInt64 = notice == .couldntReach ? 3 : 2
      Task { @MainActor in
        try? await Task.sleep(nanoseconds: seconds * 1_000_000_000)
        apply(.noticeExpired(seq: seq))
      }
    }
    return effect
  }

  private func send(_ command: String, state: WatchState) {
    send(command, recordingId: state.recordingId, bookmarkCount: state.bookmarkCount)
  }

  // The command carries the recordingId of the state on screen. One send, no retry (D11). A reply only means the
  // phone heard it, so "added" and "Saved" come from the next state; with no matching state in 3 s the reducer
  // drops the pending entry with no notice.
  private func send(_ command: String, recordingId: String, bookmarkCount: Int) {
    WKInterfaceDevice.current().play(.click)
    nextId += 1
    let id = nextId
    apply(.tap(id: id, command: command, recordingId: recordingId, bookmarkCount: bookmarkCount))
    Task { @MainActor in
      try? await Task.sleep(nanoseconds: 3_000_000_000)
      apply(.timeout(id: id))
    }
    Task { @MainActor in
      let result = await link.send(command, recordingId: recordingId)
      apply(.reply(id: id, outcome: result))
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
