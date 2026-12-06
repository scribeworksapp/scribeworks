import AudioToolbox
import AVFoundation
import Foundation

/// D3: one short vibration on start, two on stop, no sound. Best effort: iOS may not play a haptic for a
/// background intent, and nothing here fails the start or the stop.
enum LockStartHaptics {
  static func started() {
    allowDuringRecording()
    buzz()
  }

  static func stopped() {
    allowDuringRecording()
    buzz()
    DispatchQueue.main.asyncAfter(deadline: .now() + 0.25) { buzz() }
  }

  private static func allowDuringRecording() {
    try? AVAudioSession.sharedInstance().setAllowHapticsAndSystemSoundsDuringRecording(true)
  }

  private static func buzz() {
    AudioServicesPlaySystemSound(kSystemSoundID_Vibrate)
  }
}
