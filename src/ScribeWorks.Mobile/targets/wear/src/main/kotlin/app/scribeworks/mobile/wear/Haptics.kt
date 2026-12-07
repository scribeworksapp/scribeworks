package app.scribeworks.mobile.wear

import android.view.HapticFeedbackConstants
import android.view.View

/** The short confirm buzz on every send (SCR-562 D4). */
fun View.confirmHaptic() {
  performHapticFeedback(HapticFeedbackConstants.CONFIRM)
}
