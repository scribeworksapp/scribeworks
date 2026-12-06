package expo.modules.lockcard

import android.content.Context

/** Stub. TODO: replaced by the PowerManager thermal-status reader. */
object Thermal {
  fun isHot(context: Context): Boolean = false

  /** TODO: report changes through SyncEvents.thermal. */
  fun setListener(context: Context, listener: ((Boolean) -> Unit)?) {}
}
