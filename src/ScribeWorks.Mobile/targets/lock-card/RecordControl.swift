import AppIntents
import SwiftUI
import WidgetKit

/// The Record control (Lock Screen, Control Center, Action button). Kind and intent come from
/// `_shared/LockStartIntents.swift`. The action is always `RecordControlIntent`, which stops a running recording and
/// otherwise starts one, so only the label changes with the phase.
@available(iOS 18.0, *)
struct RecordControl: ControlWidget {
  var body: some ControlWidgetConfiguration {
    StaticControlConfiguration(kind: LockStartShared.controlKind, provider: RecordControlProvider()) { snapshot in
      ControlWidgetButton(action: RecordControlIntent()) {
        Label(snapshot.label, systemImage: snapshot.symbol)
      }
    }
    .displayName("Record")
    .description("Start or stop a ScribeWorks recording")
  }
}

@available(iOS 18.0, *)
struct RecordControlProvider: ControlValueProvider {
  var previewValue: RecordControlSnapshot { .idle }

  func currentValue() async throws -> RecordControlSnapshot {
    RecordControlSnapshot.read()
  }
}

extension RecordControlSnapshot {
  var label: String {
    switch phase {
    case "recording": return "Recording"
    case "paused": return "Paused"
    default: return "Record"
    }
  }

  var symbol: String { isRunning ? "stop.circle.fill" : "record.circle" }
}
