package expo.modules.lockcard

import android.content.Context
import android.os.Build
import android.os.PowerManager

/** The threshold, free of Android so a JVM test covers it. `PowerManager.THERMAL_STATUS_*` is 0 (none) to 6 (shutdown). */
object ThermalLevels {
  /** `PowerManager.THERMAL_STATUS_SEVERE`. */
  const val SEVERE = 3

  /** `Build.VERSION_CODES.Q`, the first release with a thermal status. */
  const val MIN_SDK = 29

  /** Hot is Severe or worse. Below API 29 the phone has no thermal status, so it is always cool. */
  fun isHot(status: Int, sdk: Int): Boolean = sdk >= MIN_SDK && status >= SEVERE
}

/** Remembers the last answer so that only a change is reported. */
class ThermalChanges(initial: Boolean) {
  private var last = initial

  /** True when [hot] differs from the last answer; records it. */
  @Synchronized
  fun changed(hot: Boolean): Boolean {
    if (hot == last) return false
    last = hot
    return true
  }
}

/** Reads the phone's thermal status and reports each change of hot/cool through [SyncEvents]. */
object Thermal {
  private val lock = Any()
  private var changes: ThermalChanges? = null

  /** Synchronous. Also starts the listener on first use, so the first `thermal` event follows a first read. */
  fun isHot(context: Context): Boolean {
    start(context)
    return read(context)
  }

  /** Registers one process-wide status listener (API 29+); later calls do nothing. */
  fun start(context: Context) {
    if (Build.VERSION.SDK_INT < Build.VERSION_CODES.Q) return
    synchronized(lock) {
      if (changes != null) return
      val power = powerManager(context) ?: return
      val tracker = ThermalChanges(ThermalLevels.isHot(power.currentThermalStatus, Build.VERSION.SDK_INT))
      power.addThermalStatusListener(Runnable::run) { status ->
        val hot = ThermalLevels.isHot(status, Build.VERSION.SDK_INT)
        if (tracker.changed(hot)) SyncEvents.thermal(hot)
      }
      changes = tracker
    }
  }

  private fun read(context: Context): Boolean {
    if (Build.VERSION.SDK_INT < Build.VERSION_CODES.Q) return false
    val power = powerManager(context) ?: return false
    return ThermalLevels.isHot(power.currentThermalStatus, Build.VERSION.SDK_INT)
  }

  private fun powerManager(context: Context) = context.applicationContext.getSystemService(Context.POWER_SERVICE) as? PowerManager
}
