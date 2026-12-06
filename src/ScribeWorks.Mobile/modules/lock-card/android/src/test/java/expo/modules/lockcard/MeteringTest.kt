package expo.modules.lockcard

import org.junit.Assert.assertEquals
import org.junit.Test

class MeteringTest {
  @Test
  fun `full scale is 0 dB`() = assertEquals(0.0, Metering.dbfs(32767), 1e-9)

  @Test
  fun `silence is -160 dB`() = assertEquals(-160.0, Metering.dbfs(0), 1e-9)

  @Test
  fun `half scale is about -6 dB`() = assertEquals(-6.02, Metering.dbfs(16384), 0.01)
}
