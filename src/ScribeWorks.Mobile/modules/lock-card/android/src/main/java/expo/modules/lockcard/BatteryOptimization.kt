package expo.modules.lockcard

import android.content.ActivityNotFoundException
import android.content.Context
import android.content.Intent
import android.net.Uri
import android.os.PowerManager
import android.provider.Settings

/**
 * The "Run in the background" permission: whether the app is exempt from battery optimisation, and where to change that.
 * The app never asks for REQUEST_IGNORE_BATTERY_OPTIMIZATIONS (Google Play restricts it), so the person flips it in the
 * system's own list.
 */
object BatteryOptimization {
  fun isIgnoring(context: Context): Boolean =
    context.getSystemService(PowerManager::class.java).isIgnoringBatteryOptimizations(context.packageName)

  /** The battery-optimisation list, else the app's details page when a device has no such screen. */
  fun openSettings(context: Context) {
    try {
      context.startActivity(Intent(Settings.ACTION_IGNORE_BATTERY_OPTIMIZATION_SETTINGS).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
    } catch (e: ActivityNotFoundException) {
      context.startActivity(
        Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, Uri.parse("package:" + context.packageName))
          .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
      )
    }
  }
}
