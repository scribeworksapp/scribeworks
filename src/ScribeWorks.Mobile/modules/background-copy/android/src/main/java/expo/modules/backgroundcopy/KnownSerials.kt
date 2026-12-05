package expo.modules.backgroundcopy

import android.content.Context

// The serials the person has background copy on for. The scan receiver can run with the app's process gone, so the list
// lives in SharedPreferences, not in JS.
object KnownSerials {
  private const val PREFS = "scribeworks_background_copy"
  private const val KEY = "serials"

  // A Plaud advertises its serial as 8 bytes (16 hex digits) inside its manufacturer data. Android strips the company
  // id, and the bytes before the serial are project and version fields, so the serial is looked for as a byte window.
  fun matches(manufacturerData: ByteArray?, serials: Collection<String>): Boolean {
    if (manufacturerData == null) return false
    return serials.any { serial ->
      val wanted = parseHex(serial)
      wanted != null && containsWindow(manufacturerData, wanted)
    }
  }

  fun parseHex(serial: String): ByteArray? {
    if (serial.isEmpty() || serial.length % 2 != 0) return null
    val bytes = ByteArray(serial.length / 2)
    for (i in bytes.indices) {
      val high = Character.digit(serial[2 * i], 16)
      val low = Character.digit(serial[2 * i + 1], 16)
      if (high < 0 || low < 0) return null
      bytes[i] = ((high shl 4) or low).toByte()
    }
    return bytes
  }

  private fun containsWindow(data: ByteArray, wanted: ByteArray): Boolean {
    for (start in 0..(data.size - wanted.size)) {
      var same = true
      for (i in wanted.indices) {
        if (data[start + i] != wanted[i]) {
          same = false
          break
        }
      }
      if (same) return true
    }
    return false
  }

  fun save(context: Context, serials: List<String>) {
    context.getSharedPreferences(PREFS, Context.MODE_PRIVATE).edit().putStringSet(KEY, serials.toSet()).apply()
  }

  fun load(context: Context): Set<String> =
    context.getSharedPreferences(PREFS, Context.MODE_PRIVATE).getStringSet(KEY, emptySet()) ?: emptySet()
}
