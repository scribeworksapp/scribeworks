package expo.modules.backgroundcopy

import android.Manifest
import android.app.PendingIntent
import android.bluetooth.BluetoothManager
import android.bluetooth.le.BluetoothLeScanner
import android.bluetooth.le.ScanFilter
import android.bluetooth.le.ScanSettings
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.os.ParcelUuid
import androidx.core.content.ContextCompat

// Starts and stops the BLE scan whose results go to ScanReceiver. Used by the JS module and by BootReceiver.
object ScanRegistration {
  private const val PLAUD_SERVICE_UUID = "0000504c-0000-1000-8000-00805f9b34fb"

  fun hasScanPermission(context: Context) =
    ContextCompat.checkSelfPermission(context, Manifest.permission.BLUETOOTH_SCAN) == PackageManager.PERMISSION_GRANTED

  // Null when Bluetooth is off, absent or the permission is missing.
  fun scanner(context: Context): BluetoothLeScanner? {
    if (!hasScanPermission(context)) return null
    val adapter = (context.getSystemService(Context.BLUETOOTH_SERVICE) as BluetoothManager).adapter
    return if (adapter != null && adapter.isEnabled) adapter.bluetoothLeScanner else null
  }

  // Scans for the Plaud service (16-bit 0x504C) with manufacturer data from company 0x005D. FIRST_MATCH fires when a
  // device appears, not on every advertisement. The receiver then checks the serial. Returns the startScan code (0 = ok).
  fun start(scanner: BluetoothLeScanner, context: Context): Int {
    val filter = ScanFilter.Builder()
      .setServiceUuid(ParcelUuid.fromString(PLAUD_SERVICE_UUID))
      .setManufacturerData(ScanReceiver.COMPANY_ID, ByteArray(0))
      .build()
    val settings = ScanSettings.Builder()
      .setScanMode(ScanSettings.SCAN_MODE_LOW_POWER)
      .setCallbackType(ScanSettings.CALLBACK_TYPE_FIRST_MATCH)
      .build()
    return scanner.startScan(listOf(filter), settings, pendingIntent(context))
  }

  // Mutable, because the scanner adds the results to the intent. Explicit, so Android 14 accepts it.
  fun pendingIntent(context: Context): PendingIntent =
    PendingIntent.getBroadcast(
      context,
      0,
      Intent(context, ScanReceiver::class.java),
      PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_MUTABLE
    )
}
