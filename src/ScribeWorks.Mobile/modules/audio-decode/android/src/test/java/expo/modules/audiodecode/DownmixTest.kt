package expo.modules.audiodecode

import org.junit.Assert.assertEquals
import org.junit.Test

class DownmixTest {
  @Test
  fun Downmix_WhenStereo_ShouldAverageChannels() {
    val mono = Downmix.toMono(floatArrayOf(1f, 0f, 0.5f, -0.5f), 2)
    assertEquals(listOf(0.5f, 0f), mono.toList())
  }

  @Test
  fun Downmix_WhenMono_ShouldKeepSamples() {
    assertEquals(listOf(0.25f, -0.25f), Downmix.toMono(floatArrayOf(0.25f, -0.25f), 1).toList())
  }

  @Test
  fun Downmix_WhenPcm16_ShouldScaleToFloats() {
    val mono = Downmix.fromPcm16(shortArrayOf(16384, 16384, -32768, 0), 2)
    assertEquals(listOf(0.5f, -0.5f), mono.toList())
  }
}
