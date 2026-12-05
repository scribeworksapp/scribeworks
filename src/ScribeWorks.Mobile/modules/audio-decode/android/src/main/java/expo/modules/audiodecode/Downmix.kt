package expo.modules.audiodecode

/** Turns the decoder's interleaved PCM into mono floats in [-1, 1]. */
object Downmix {
  /** Averages the channels of each frame. `interleaved` holds frames of `channels` samples. */
  fun toMono(interleaved: FloatArray, channels: Int): FloatArray {
    require(channels >= 1) { "channels must be at least 1" }
    if (channels == 1) return interleaved.copyOf()
    val frames = interleaved.size / channels
    val mono = FloatArray(frames)
    for (frame in 0 until frames) {
      var sum = 0f
      val base = frame * channels
      for (channel in 0 until channels) sum += interleaved[base + channel]
      mono[frame] = sum / channels
    }
    return mono
  }

  /** 16-bit PCM (what MediaCodec emits) to floats, then to mono. */
  fun fromPcm16(interleaved: ShortArray, channels: Int): FloatArray {
    val floats = FloatArray(interleaved.size) { interleaved[it] / 32768f }
    return toMono(floats, channels)
  }
}
