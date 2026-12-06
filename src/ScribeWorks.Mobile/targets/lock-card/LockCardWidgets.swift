import SwiftUI
import WidgetKit

@main
struct LockCardWidgets: WidgetBundle {
  var body: some Widget {
    if #available(iOS 18.0, *) {
      LockCardLiveActivitySmall()
    } else {
      LockCardLiveActivity()
    }
  }
}
