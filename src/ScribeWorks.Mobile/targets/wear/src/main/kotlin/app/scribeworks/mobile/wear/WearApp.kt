package app.scribeworks.mobile.wear

import android.app.Application
import android.app.NotificationChannel
import android.app.NotificationManager

class WearApp : Application() {
  override fun onCreate() {
    super.onCreate()
    createRecordingChannel()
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
