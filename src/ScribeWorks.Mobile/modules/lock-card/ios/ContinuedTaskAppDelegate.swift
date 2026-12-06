import ExpoModulesCore

/// Registers the continued-processing launch handler before the app finishes launching, as BGTaskScheduler requires.
public final class ContinuedTaskAppDelegate: ExpoAppDelegateSubscriber {
  public func application(
    _ application: UIApplication,
    didFinishLaunchingWithOptions launchOptions: [UIApplication.LaunchOptionsKey: Any]? = nil
  ) -> Bool {
    ContinuedTask.registerAtLaunch()
    return true
  }
}
