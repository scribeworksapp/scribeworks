package expo.modules.backgroundcopy

import android.app.NotificationManager
import android.content.Context
import android.content.Intent
import expo.modules.kotlin.exception.CodedException
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

class BackgroundCopyModule : Module() {
  private val context: Context
    get() = appContext.reactContext ?: throw CodedException("ERR_NO_CONTEXT", "No Android context", null)

  override fun definition() = ModuleDefinition {
    Name("BackgroundCopy")

    AsyncFunction("registerScan") { serials: List<String> ->
      if (!ScanRegistration.hasScanPermission(context)) {
        throw CodedException("ERR_PERMISSION", "BLUETOOTH_SCAN is not granted", null)
      }
      val scanner = ScanRegistration.scanner(context)
        ?: throw CodedException("ERR_BLUETOOTH_OFF", "Bluetooth is off", null)
      KnownSerials.save(context, serials)
      val code = ScanRegistration.start(scanner, context)
      if (code != 0) throw CodedException("ERR_SCAN", "startScan failed with code $code", null)
    }

    AsyncFunction("unregisterScan") {
      KnownSerials.save(context, emptyList())
      ScanRegistration.scanner(context)?.stopScan(ScanRegistration.pendingIntent(context))
    }

    Function("showProgress") { text: String, done: Int, total: Int ->
      val manager = context.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
      manager.notify(
        BackgroundCopyService.NOTIFICATION_ID,
        BackgroundCopyService.buildNotification(context, text, done, total)
      )
    }

    Function("stopService") {
      context.stopService(Intent(context, BackgroundCopyService::class.java))
    }
  }
}
