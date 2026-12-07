package expo.modules.lockcard

/** How a recording began (C1). `LOCK_SCREEN` = the Quick Settings tile, locked or not; `APP` = the in-app Record button. */
enum class StartedFrom(val wire: String) {
  APP("app"),
  LOCK_SCREEN("lockScreen");

  companion object {
    /** A missing or unknown value reads as [APP]: files written before this Feature have no key. */
    fun fromWire(wire: String?): StartedFrom = values().firstOrNull { it.wire == wire } ?: APP
  }
}
