import ExpoModulesCore

public final class ContinuedTaskAppDelegate: ExpoAppDelegateSubscriber {
  public func application(
    _ application: UIApplication,
    didFinishLaunchingWithOptions launchOptions: [UIApplication.LaunchOptionsKey: Any]? = nil
  ) -> Bool {
    ContinuedTask.observeAtLaunch()
    return true
  }
}
