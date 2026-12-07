package expo.modules.lockcard

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class ThermalTest {
  private val q = 29

  @Test
  fun Thermal_MapsStatusLevels() {
    // THERMAL_STATUS_NONE, LIGHT, MODERATE are cool; SEVERE, CRITICAL, EMERGENCY, SHUTDOWN are hot.
    assertEquals(listOf(false, false, false), (0..2).map { ThermalLevels.isHot(it, q) })
    assertEquals(listOf(true, true, true, true), (3..6).map { ThermalLevels.isHot(it, q) })
    assertEquals(3, ThermalLevels.SEVERE)
    // Below API 29 there is no thermal status: always cool, whatever the number.
    assertFalse(ThermalLevels.isHot(6, 28))
    assertTrue(ThermalLevels.isHot(3, 30))
  }

  @Test
  fun Thermal_ReportsOnlyChanges() {
    val changes = ThermalChanges(initial = false)
    assertFalse("cool again is no change", changes.changed(false))
    assertTrue(changes.changed(true))
    assertFalse("a second hot status is no change", changes.changed(true))
    assertTrue(changes.changed(false))
  }
}
