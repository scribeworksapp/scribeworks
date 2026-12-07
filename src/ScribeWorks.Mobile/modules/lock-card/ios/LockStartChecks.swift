import ActivityKit
import AVFoundation
import Foundation
import os.log

/// The log of the lock-start path. A TestFlight device log under category `LockStart` shows whether the locked
/// audio session was refused.
let lockStartLog = OSLog(subsystem: "app.scribeworks.mobile", category: "LockStart")

/// The checks before a locked start (S10-S15), in the order the handshake answers them.
enum LockStartChecks {
  /// D12: a locked start refuses under 200 MB free.
  static let minimumFreeBytes: Int64 = 200_000_000

  /// The first refusal, or nil when the start may go ahead. Order: beforeFirstUnlock, alreadyRecording,
  /// needsUnlock (setting off, whatever the lock state), noMicPermission, cardsOff, noSpace.
  static func firstRefusal() -> LockStartOutcome? {
    if LockStartStore.beforeFirstUnlock { return .beforeFirstUnlock }
    if LockCardRecorder.shared.status()["phase"] as? String != "idle" { return .alreadyRecording }
    if !LockStartStore.enabled { return .needsUnlock }
    if !micGranted() { return .noMicPermission }
    // An AudioRecordingIntent must show a Live Activity.
    if !ActivityAuthorizationInfo().areActivitiesEnabled { return .cardsOff }
    if freeBytes() < minimumFreeBytes { return .noSpace }
    return nil
  }

  /// `AVAudioApplication` is iOS 17+; the pod's floor is 16.4.
  private static func micGranted() -> Bool {
    if #available(iOS 17.0, *) {
      return AVAudioApplication.shared.recordPermission == .granted
    }
    return AVAudioSession.sharedInstance().recordPermission == .granted
  }

  private static func freeBytes() -> Int64 {
    let directory = FileManager.default.urls(for: .documentDirectory, in: .userDomainMask)[0]
    let values = try? directory.resourceValues(forKeys: [.volumeAvailableCapacityForImportantUsageKey])
    return values?.volumeAvailableCapacityForImportantUsage ?? Int64.max
  }
}
