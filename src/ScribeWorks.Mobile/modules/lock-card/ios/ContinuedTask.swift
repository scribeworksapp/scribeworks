import Foundation

/// The iOS 26+ continued-processing window.
// TODO: submit a BGContinuedProcessingTask, run it, and emit the window events.
enum ContinuedTask {
  static func begin(_ card: CardPayload) async -> Bool { false }
  static func arm(_ card: CardPayload?) {}
  static func update(_ card: CardPayload) {}
  static func end(_ card: CardPayload?, lingerMs: Int) {}
  static func continuedSupported() -> Bool {
    if #available(iOS 26, *) { return true }
    return false
  }
}
