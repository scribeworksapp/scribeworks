import Foundation

/// How a recording began (C1). `lockScreen` is any start from the iPhone control, Siri or the Action button (D10);
/// `app` is the in-app Record button. The raw values are the strings of the pending-stops file and of JS.
enum StartedFrom: String, Codable {
  case app
  case lockScreen
}
