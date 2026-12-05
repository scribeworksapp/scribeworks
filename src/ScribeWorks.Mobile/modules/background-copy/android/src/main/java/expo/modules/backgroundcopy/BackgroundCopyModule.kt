package expo.modules.backgroundcopy

import android.Manifest
import android.app.NotificationManager
import android.app.PendingIntent
import android.bluetooth.BluetoothManager
import android.bluetooth.le.ScanFilter
import android.bluetooth.le.ScanSettings
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.os.ParcelUuid
import androidx.core.content.ContextCompat
import expo.modules.kotlin.exception.CodedException
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

class BackgroundCopyModule : Module() {
  private val context: Context
    get() = appContext.reactContext ?: throw CodedException("ERR_NO_CONTEXT", "No Android context", null)

  override fun definition() = ModuleDefinition {
    Name("BackgroundCopy")

    // Scans for the Plaud service (16-bit 0x504C) with manufacturer data from company 0x005D, and delivers the results to
    // ScanReceiver. FIRST_MATCH fires when a device appears, not on every advertisement. The receiver then checks the serial.
    AsyncFunction("registerScan") { serials: List<String> ->
      val scanner = scanner()
      KnownSerials.save(context, serials)
      val filter = ScanFilter.Builder()
        .setServiceUuid(ParcelUuid.fromString("0000504c-0000-1000-8000-00805f9b34fb"))
        .setManufacturerData(ScanReceiver.COMPANY_ID, ByteArray(0))
        .build()
      val settings = ScanSettings.Builder()
        .setScanMode(ScanSettings.SCAN_MODE_LOW_POWER)
        .setCallbackType(ScanSettings.CALLBACK_TYPE_FIRST_MATCH)
        .build()
      val code = scanner.startScan(listOf(filter), settings, pendingIntent())
      if (code != 0) throw CodedException("ERR_SCAN", "startScan failed with code $code", null)
    }

    AsyncFunction("unregisterScan") {
      KnownSerials.save(context, emptyList())
      val adapter = (context.getSystemService(Context.BLUETOOTH_SERVICE) as BluetoothManager).adapter
      if (adapter?.isEnabled == true && hasScanPermission()) {
        adapter.bluetoothLeScanner?.stopScan(pendingIntent())
      }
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

  private fun hasScanPermission() =
    ContextCompat.checkSelfPermission(context, Manifest.permission.BLUETOOTH_SCAN) == PackageManager.PERMISSION_GRANTED

  private fun scanner(): android.bluetooth.le.BluetoothLeScanner {
    if (!hasScanPermission()) throw CodedException("ERR_PERMISSION", "BLUETOOTH_SCAN is not granted", null)
    val adapter = (context.getSystemService(Context.BLUETOOTH_SERVICE) as BluetoothManager).adapter
    if (adapter == null || !adapter.isEnabled) throw CodedException("ERR_BLUETOOTH_OFF", "Bluetooth is off", null)
    return adapter.bluetoothLeScanner ?: throw CodedException("ERR_BLUETOOTH_OFF", "No BLE scanner", null)
  }

  // Mutable, because the scanner adds the results to the intent. Explicit, so Android 14 accepts it.
  private fun pendingIntent(): PendingIntent =
    PendingIntent.getBroadcast(
      context,
      0,
      Intent(context, ScanReceiver::class.java),
      PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_MUTABLE
    )
}
