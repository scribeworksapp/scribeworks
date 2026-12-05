package expo.modules.audiodecode

/**
 * Streaming linear resampler for mono audio. Feed it consecutive buffers; the last input sample and the fractional
 * position are carried between calls, so the output has no seam at the buffer edges.
 */
class Resampler(private val inRate: Int, private val outRate: Int) {
  private val step = inRate.toDouble() / outRate
  private var position = 0.0
  private var carry = 0f
  private var hasCarry = false

  fun process(input: FloatArray): FloatArray {
    if (inRate == outRate) return input.copyOf()
    val size = input.size + if (hasCarry) 1 else 0
    if (size == 0) return FloatArray(0)
    fun at(index: Int): Float =
      if (hasCarry) {
        if (index == 0) carry else input[index - 1]
      } else {
        input[index]
      }

    val out = ArrayList<Float>((input.size / step).toInt() + 2)
    while (true) {
      val index = position.toInt()
      if (index + 1 >= size) break
      val fraction = (position - index).toFloat()
      val a = at(index)
      out.add(a + (at(index + 1) - a) * fraction)
      position += step
    }
    carry = at(size - 1)
    hasCarry = true
    position -= (size - 1)
    return out.toFloatArray()
  }
}
