package app.scribeworks.mobile.wear

import android.app.Application
import android.app.NotificationChannel
import android.app.NotificationManager
import android.content.pm.PackageManager
import androidx.wear.phone.interactions.notifications.BridgingConfig
import androidx.wear.phone.interactions.notifications.BridgingManager

class WearApp : Application() {
  override fun onCreate() {
    super.onCreate()
    createRecordingChannel()
    // D7: our own ongoing activity replaces the phone recording card, so stop bridging the phone's notifications.
    // BridgingManager throws on a device that isn't a watch (Robolectric tests), so check first.
    if (packageManager.hasSystemFeature(PackageManager.FEATURE_WATCH)) {
      BridgingManager.fromContext(this).setConfig(BridgingConfig.Builder(this, false).build())
    }
  }

  private fun createRecordingChannel() {
    val channel =
      NotificationChannel(
        RECORDING_CHANNEL_ID,
        getString(R.string.channel_recording_name),
        NotificationManager.IMPORTANCE_LOW,
      ).apply { description = getString(R.string.channel_recording_description) }
    getSystemService(NotificationManager::class.java).createNotificationChannel(channel)
  }

  companion object {
    /** The channel for the watch's ongoing activity while the phone records. */
    const val RECORDING_CHANNEL_ID = "recording"
  }
}
