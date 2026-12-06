import AppIntents

/// Siri phrases for the lock-screen start. Compiled into the app target only, by `withAppShortcuts.js`:
/// the pod can't see `StartRecordingIntent`, and `_shared` would link this into the widget extension too.
@available(iOS 18.0, *)
struct ScribeWorksShortcuts: AppShortcutsProvider {
  static var appShortcuts: [AppShortcut] {
    AppShortcut(
      intent: StartRecordingIntent(),
      phrases: ["Start a recording in \(.applicationName)", "Record with \(.applicationName)"],
      shortTitle: "Record",
      systemImageName: "mic")
  }
}
