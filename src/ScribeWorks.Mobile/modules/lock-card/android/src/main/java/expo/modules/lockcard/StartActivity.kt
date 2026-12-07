package expo.modules.lockcard

import android.app.Activity
import android.os.Bundle

/**
 * The invisible, non-exported screen the tile opens over the lock screen. It draws nothing (translucent theme) and
 * stays open until the start reports: being visible is what lets the microphone foreground service start on Android 14+.
 */
class StartActivity : Activity() {
  override fun onCreate(savedInstanceState: Bundle?) {
    super.onCreate(savedInstanceState)
    LockStart.begin(this) { outcome ->
      LockStartNotices.post(applicationContext, outcome)
      if (!isFinishing) finish()
    }
  }
}
