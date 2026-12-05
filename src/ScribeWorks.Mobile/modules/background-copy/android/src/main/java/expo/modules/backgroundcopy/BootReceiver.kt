package expo.modules.backgroundcopy

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent

// A scan PendingIntent does not survive a reboot or an app update. This puts it back for the saved serials, so background
// copy works again before the person opens the app. If Bluetooth is off, the app registers it on its next start.
class BootReceiver : BroadcastReceiver() {
  override fun onReceive(context: Context, intent: Intent) {
    if (intent.action != Intent.ACTION_BOOT_COMPLETED && intent.action != Intent.ACTION_MY_PACKAGE_REPLACED) return
    if (KnownSerials.load(context).isEmpty()) return
    val scanner = ScanRegistration.scanner(context) ?: return
    ScanRegistration.start(scanner, context)
  }
}
