import ExpoModulesCore
import UIKit

/// Starts the watch bridge at launch, so a command from the watch can wake the app.
public final class LockCardAppDelegate: ExpoAppDelegateSubscriber {
  public func application(
    _ application: UIApplication,
    didFinishLaunchingWithOptions launchOptions: [UIApplication.LaunchOptionsKey: Any]? = nil
  ) -> Bool {
    WatchBridges.activate()
    return true
  }
}
