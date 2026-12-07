package app.scribeworks.mobile.wear

import android.Manifest
import android.content.pm.PackageManager
import android.os.Build
import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.activity.result.contract.ActivityResultContracts
import androidx.core.content.ContextCompat
import app.scribeworks.mobile.wear.app.RemoteScreen

class MainActivity : ComponentActivity() {
  // The ongoing activity needs the notification permission. A refusal changes nothing on the screen.
  private val askNotifications = registerForActivityResult(ActivityResultContracts.RequestPermission()) {}

  override fun onCreate(savedInstanceState: Bundle?) {
    super.onCreate(savedInstanceState)
    askForNotificationsOnFirstOpen()
    setContent { WearTheme { RemoteScreen(PhoneLinks.get(this)) } }
  }

  private fun askForNotificationsOnFirstOpen() {
    if (Build.VERSION.SDK_INT < Build.VERSION_CODES.TIRAMISU) return
    val prefs = getSharedPreferences("app", MODE_PRIVATE)
    if (prefs.getBoolean(ASKED_NOTIFICATIONS, false)) return
    prefs.edit().putBoolean(ASKED_NOTIFICATIONS, true).apply()
    val granted =
      ContextCompat.checkSelfPermission(this, Manifest.permission.POST_NOTIFICATIONS) == PackageManager.PERMISSION_GRANTED
    if (!granted) askNotifications.launch(Manifest.permission.POST_NOTIFICATIONS)
  }

  private companion object {
    const val ASKED_NOTIFICATIONS = "asked_notifications"
  }
}
