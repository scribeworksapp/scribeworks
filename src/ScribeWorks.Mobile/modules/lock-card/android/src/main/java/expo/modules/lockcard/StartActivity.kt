package expo.modules.lockcard

import android.app.Activity
import android.app.KeyguardManager
import android.content.Intent
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.util.Log

/**
 * The invisible, non-exported screen the tile opens over the lock screen. It draws nothing (translucent theme) and
 * stays open until the start reports: being visible is what lets the microphone foreground service start on Android 14+.
 *
 * The Record app-list entry (RecordEntry alias) opens it too. The tile has already routed by then; the alias has
 * not, so an alias launch routes here with the tile's rules (TileClick.route).
 */
class StartActivity : Activity() {
  private val entryFlow = RecordEntryFlow()

  override fun onCreate(savedInstanceState: Bundle?) {
    super.onCreate(savedInstanceState)
    // A tile launch has already routed; it goes through the same pending gate so an alias launch can't cut in.
    if (RecordEntry.isAliasLaunch(intent.component?.className)) routeAliasLaunch() else entryFlow.launch(TileAction.START, ports())
  }

  // singleInstance: a second launch while this screen is alive arrives here, not in onCreate.
  override fun onNewIntent(intent: Intent) {
    super.onNewIntent(intent)
    if (!RecordEntry.isAliasLaunch(intent.component?.className)) {
      Log.i(TAG, "Launched again from the tile; ignored")
      return
    }
    setIntent(intent)
    if (!routeAliasLaunch()) Log.i(TAG, "Record opened again while a start or an unlock is pending; ignored")
  }

  private fun routeAliasLaunch(): Boolean {
    val userUnlocked = LockStartPrefs.unlocked(this)
    val action = TileClick.route(
      userUnlocked = userUnlocked,
      keyguardLocked = getSystemService(KeyguardManager::class.java)?.isKeyguardLocked ?: false,
      enabled = LockStartPrefs.enabled(this),
      cardsEnabled = userUnlocked && CardSettings.cardsEnabled(this),
      phase = RecordEntryFlow.phaseOf(RecorderController.status()),
    )
    return entryFlow.launch(action, ports())
  }

  private fun ports() = RecordEntryPorts(
    stop = { LockStart.stopFromLockScreen(this) },
    dismissKeyguard = ::dismissKeyguard,
    begin = { onDone -> beginAndFinish(onDone) },
    openSetup = ::openSetup,
    isAlive = { !isFinishing && !isDestroyed },
    finish = { if (!isFinishing) finish() },
  )

  private fun beginAndFinish(onDone: () -> Unit) {
    LockStart.begin(this) { outcome ->
      LockStartNotices.post(applicationContext, outcome)
      onDone()
      if (!isFinishing) finish()
    }
  }

  private fun dismissKeyguard(onDismissed: () -> Unit, onFailed: () -> Unit) {
    val keyguard = getSystemService(KeyguardManager::class.java)
    if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O || keyguard == null) {
      onFailed()
      return
    }
    keyguard.requestDismissKeyguard(
      this,
      object : KeyguardManager.KeyguardDismissCallback() {
        override fun onDismissSucceeded() = onDismissed()
        override fun onDismissCancelled() = onFailed()
        override fun onDismissError() = onFailed()
      },
    )
  }

  private fun openSetup() = startActivity(
    Intent(Intent.ACTION_VIEW, Uri.parse("scribeworks://lock-screen-start"))
      .setPackage(packageName)
      .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK),
  )

  private companion object {
    const val TAG = "StartActivity"
  }
}
