import Foundation

/// The outcome of one `sendMessage`. Only an `["ok": true]` reply with no error is `.sent`; an error, a missing reply
/// or a reply of any other shape is `.failed`.
func result(reply: [String: Any]?, error: Error?) -> SendResult {
  if error != nil { return .failed }
  guard let reply, reply["ok"] as? Bool == true else { return .failed }
  return .sent
}
