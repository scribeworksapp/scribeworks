import ActivityKit
import Foundation
import UIKit

/// Whether the system lets the app show its lock-screen card (Live Activities), and the way to the settings page.
enum CardSettings {
  static func allowed() async -> Bool {
    if #available(iOS 16.1, *) { return ActivityAuthorizationInfo().areActivitiesEnabled }
    return false
  }

  static func open() {
    DispatchQueue.main.async {
      guard let url = URL(string: UIApplication.openSettingsURLString) else { return }
      UIApplication.shared.open(url)
    }
  }
}
