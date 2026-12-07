package expo.modules.lockcard

import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class LockStartPrefsTest {
  private class MapStore : LockStartStore {
    val values = HashMap<String, Boolean>()
    override fun getBoolean(key: String) = values[key] ?: false
    override fun putBoolean(key: String, value: Boolean) { values[key] = value }
  }

  @Test
  fun `defaults are false`() {
    val store = MapStore()
    assertFalse(LockStartPrefs.enabled(store))
    assertFalse(LockStartPrefs.tileAdded(store))
  }

  @Test
  fun `set and get are independent`() {
    val store = MapStore()
    LockStartPrefs.setEnabled(store, true)
    assertTrue(LockStartPrefs.enabled(store))
    assertFalse(LockStartPrefs.tileAdded(store))
    LockStartPrefs.setTileAdded(store, true)
    LockStartPrefs.setEnabled(store, false)
    assertFalse(LockStartPrefs.enabled(store))
    assertTrue(LockStartPrefs.tileAdded(store))
  }
}
