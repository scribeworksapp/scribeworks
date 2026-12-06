import ActivityKit
import Foundation

struct LockCardAttributes: ActivityAttributes {
  struct ContentState: Codable, Hashable {
    var phase: String  // "recording" | "paused" | "saved"
    var timerStart: Date  // now - elapsed, for Text(timerInterval:pauseTime:)
    var pausedElapsedSeconds: Double?  // set while paused
    var bookmarkCount: Int
  }
}
