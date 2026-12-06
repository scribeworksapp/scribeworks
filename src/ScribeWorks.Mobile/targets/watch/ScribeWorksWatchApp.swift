import SwiftUI

@main
struct ScribeWorksWatchApp: App {
  // WCSession has one delegate: make() runs once per process.
  @StateObject private var link = PhoneLinks.make()

  var body: some Scene {
    WindowGroup {
      RootView(link: link)
    }
  }
}
