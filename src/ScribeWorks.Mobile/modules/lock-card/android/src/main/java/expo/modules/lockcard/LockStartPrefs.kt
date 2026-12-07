package expo.modules.lockcard

import android.content.Context
import android.os.UserManager

/** The two values behind the lock-screen start. Injected so the defaults and the round trip run on the JVM. */
interface LockStartStore {
  fun getBoolean(key: String): Boolean
  fun putBoolean(key: String, value: Boolean)
}

/** The setting and the tile flag (C3), in SharedPreferences `scribeworks.lockstart` (credential-protected storage). */
object LockStartPrefs {
  const val NAME = "scribeworks.lockstart"
  const val KEY_ENABLED = "enabled"
  const val KEY_TILE_ADDED = "tileAdded"

  fun enabled(store: LockStartStore): Boolean = store.getBoolean(KEY_ENABLED)

  fun setEnabled(store: LockStartStore, value: Boolean) = store.putBoolean(KEY_ENABLED, value)

  fun tileAdded(store: LockStartStore): Boolean = store.getBoolean(KEY_TILE_ADDED)

  fun setTileAdded(store: LockStartStore, value: Boolean) = store.putBoolean(KEY_TILE_ADDED, value)

  /** Before the first unlock the storage can't be read: the setting reads as off, and nothing is written. */
  fun enabled(context: Context): Boolean = unlocked(context) && enabled(store(context))

  fun setEnabled(context: Context, value: Boolean) = setEnabled(store(context), value)

  fun tileAdded(context: Context): Boolean = unlocked(context) && tileAdded(store(context))

  fun setTileAdded(context: Context, value: Boolean) {
    if (unlocked(context)) setTileAdded(store(context), value)
  }

  fun unlocked(context: Context): Boolean = context.getSystemService(UserManager::class.java)?.isUserUnlocked ?: true

  private fun store(context: Context): LockStartStore {
    val prefs = context.getSharedPreferences(NAME, Context.MODE_PRIVATE)
    return object : LockStartStore {
      override fun getBoolean(key: String) = prefs.getBoolean(key, false)
      override fun putBoolean(key: String, value: Boolean) = prefs.edit().putBoolean(key, value).apply()
    }
  }
}
