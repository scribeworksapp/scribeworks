package expo.modules.backgroundcopy

import android.bluetooth.le.BluetoothLeScanner
import android.bluetooth.le.ScanResult
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.os.Build
import androidx.core.content.ContextCompat

// Receives the BLE scan PendingIntent. If a known serial is in the results it starts the foreground service.
class ScanReceiver : BroadcastReceiver() {
  override fun onReceive(context: Context, intent: Intent) {
    val results = scanResults(intent) ?: return
    val serials = KnownSerials.load(context)
    val hit = results.firstOrNull {
      KnownSerials.matches(it.scanRecord?.getManufacturerSpecificData(COMPANY_ID), serials)
    } ?: return
    val service = Intent(context, BackgroundCopyService::class.java)
      .putExtra(BackgroundCopyService.EXTRA_DEVICE, hit.scanRecord?.deviceName ?: "your recorder")
    ContextCompat.startForegroundService(context, service)
  }

  @Suppress("DEPRECATION")
  private fun scanResults(intent: Intent): List<ScanResult>? =
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
      intent.getParcelableArrayListExtra(BluetoothLeScanner.EXTRA_LIST_SCAN_RESULT, ScanResult::class.java)
    } else {
      intent.getParcelableArrayListExtra(BluetoothLeScanner.EXTRA_LIST_SCAN_RESULT)
    }

  companion object {
    const val COMPANY_ID = 0x005D
  }
}
