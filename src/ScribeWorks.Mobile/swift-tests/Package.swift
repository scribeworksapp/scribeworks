// swift-tools-version:5.9
import PackageDescription

// Runs the pure Swift of the watch protocol on macOS (CI: `swift test --package-path src/ScribeWorks.Mobile/swift-tests`).
// Sources/WatchLogic holds relative symlinks to the pure files; a new pure file adds a symlink and its own test file,
// never an edit here. Pure files import Foundation only (no UIKit, WatchKit, WatchConnectivity or ExpoModulesCore).
let package = Package(
  name: "WatchLogic",
  platforms: [.macOS(.v13)],
  targets: [
    .target(name: "WatchLogic"),
    .testTarget(name: "WatchLogicTests", dependencies: ["WatchLogic"])
  ]
)
