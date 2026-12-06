package expo.modules.lockcard

import android.app.Activity
import android.os.Bundle

/** The invisible, non-exported screen the tile opens over the lock screen. */
class StartActivity : Activity() {
  override fun onCreate(savedInstanceState: Bundle?) {
    super.onCreate(savedInstanceState)
    // TODO: replace with LockStart.begin, then finish when it reports.
    finish()
  }
}
