#if DEBUG
  import SwiftUI

  /// A link for `#Preview`s of `RootView`: shows a fixed state and answers every send with a fixed result.
  final class FakePhoneLink: PhoneLink {
    @Published var state: LinkState
    private let result: SendResult

    init(state: LinkState, result: SendResult = .sent) {
      self.state = state
      self.result = result
    }

    func send(_ command: String, recordingId: String) async -> SendResult { result }
  }

  #Preview("A3 stop confirm (tap Stop)") {
    RootView(
      link: FakePhoneLink(
        state: .connected(
          WatchState(
            phase: "paused", recordingId: "r1", elapsedMs: 2_052_000, sentAtMs: 0, bookmarkCount: 2)
        )))
  }
#endif
