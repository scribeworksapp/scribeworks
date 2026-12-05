package expo.modules.audiodecode

import kotlin.math.PI
import kotlin.math.abs
import kotlin.math.sin
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test

class ResamplerTest {
  private fun stereoSine(rate: Int, seconds: Int): FloatArray {
    val frames = rate * seconds
    val data = FloatArray(frames * 2)
    for (i in 0 until frames) {
      val v = sin(2 * PI * 440 * i / rate).toFloat()
      data[2 * i] = v
      data[2 * i + 1] = v
    }
    return data
  }

  @Test
  fun Resampler_When44kStereoToMono16k_ShouldKeepDuration() {
    val mono = Downmix.toMono(stereoSine(44_100, 2), 2)
    val out = Resampler(44_100, 16_000).process(mono)
    assertTrue("got ${out.size}", abs(out.size - 32_000) <= 2)
  }

  @Test
  fun Resampler_WhenFedInSmallBuffers_ShouldMatchOneBigBuffer() {
    val mono = Downmix.toMono(stereoSine(44_100, 1), 2)
    val whole = Resampler(44_100, 16_000).process(mono)
    val streaming = Resampler(44_100, 16_000)
    val pieces = mono.toList().chunked(1_000).flatMap { streaming.process(it.toFloatArray()).toList() }
    assertEquals(whole.size, pieces.size)
    for (i in whole.indices) assertEquals(whole[i], pieces[i], 1e-5f)
  }

  @Test
  fun Resampler_WhenSameRate_ShouldReturnTheInput() {
    val input = floatArrayOf(0.1f, 0.2f, 0.3f)
    assertEquals(input.toList(), Resampler(16_000, 16_000).process(input).toList())
  }
}
