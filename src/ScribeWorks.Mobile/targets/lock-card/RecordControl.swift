import AppIntents
import SwiftUI
import WidgetKit

/// The Record control (Lock Screen, Control Center, Action button). Kind and intent come from
/// `_shared/LockStartIntents.swift`.
@available(iOS 18.0, *)
struct RecordControl: ControlWidget {
  var body: some ControlWidgetConfiguration {
    StaticControlConfiguration(kind: LockStartShared.controlKind) {
      // TODO: a ControlValueProvider that reads the phase from the App Group and changes the label and the time.
      ControlWidgetButton(action: RecordControlIntent()) {
        Label("Record", systemImage: "record.circle")
      }
    }
    .displayName("Record")
    .description("Start or stop a recording.")
  }
}
