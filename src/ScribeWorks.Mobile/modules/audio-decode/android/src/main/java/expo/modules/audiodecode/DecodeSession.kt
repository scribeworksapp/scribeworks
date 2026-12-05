package expo.modules.audiodecode

import android.content.Context
import android.media.MediaCodec
import android.media.MediaExtractor
import android.media.MediaFormat
import android.net.Uri
import java.nio.ByteOrder

class UnsupportedAudioException(message: String, cause: Throwable? = null) : Exception(message, cause)

class Chunk(val startMs: Double, val samples: FloatArray)

/** One open file: MediaExtractor feeds MediaCodec; output is downmixed and resampled to 16 kHz mono floats. */
class DecodeSession(context: Context, uri: String, fromMs: Double) {
  private val extractor = MediaExtractor()
  private var codec: MediaCodec? = null
  private val info = MediaCodec.BufferInfo()
  private var inputDone = false
  private var outputDone = false
  private var channels = 1
  private var resampler: Resampler? = null
  private var pendingSkip = 0L
  private var skipUnset = false
  private var producedSamples = 0L
  private val startMs = fromMs

  init {
    try {
      extractor.setDataSource(context, Uri.parse(uri), null)
      val track = (0 until extractor.trackCount).firstOrNull {
        extractor.getTrackFormat(it).getString(MediaFormat.KEY_MIME)?.startsWith("audio/") == true
      } ?: throw UnsupportedAudioException("No audio track in $uri")
      extractor.selectTrack(track)
      val format = extractor.getTrackFormat(track)
      val mime = format.getString(MediaFormat.KEY_MIME)!!
      configure(format)
      codec = MediaCodec.createDecoderByType(mime).also {
        it.configure(format, null, null, 0)
        it.start()
      }
      if (fromMs > 0) extractor.seekTo((fromMs * 1000).toLong(), MediaExtractor.SEEK_TO_PREVIOUS_SYNC)
      // The seek lands on a sync frame at or before fromMs; the samples before fromMs are dropped on the way out.
      skipUnset = fromMs > 0
    } catch (e: UnsupportedAudioException) {
      close()
      throw e
    } catch (e: Exception) {
      close()
      throw UnsupportedAudioException("Cannot decode $uri: ${e.message}", e)
    }
  }

  private fun configure(format: MediaFormat) {
    channels = format.getInteger(MediaFormat.KEY_CHANNEL_COUNT)
    resampler = Resampler(format.getInteger(MediaFormat.KEY_SAMPLE_RATE), TARGET_RATE)
  }

  /** Up to `chunkMs` of audio, or null at the end of the file. */
  fun read(chunkMs: Int): Chunk? {
    val wanted = TARGET_RATE.toLong() * chunkMs / 1000
    val out = ArrayList<FloatArray>()
    var count = 0L
    while (count < wanted && !outputDone) {
      val samples = pump() ?: continue
      count += samples.size
      out.add(samples)
    }
    if (count == 0L) return null
    val all = FloatArray(count.toInt())
    var at = 0
    for (part in out) {
      part.copyInto(all, at)
      at += part.size
    }
    val chunkStart = startMs + producedSamples * 1000.0 / TARGET_RATE
    producedSamples += count
    return Chunk(chunkStart, all)
  }

  /** One round of feeding input and draining output. Returns decoded 16 kHz mono samples, or null if none yet. */
  private fun pump(): FloatArray? {
    val codec = codec!!
    if (!inputDone) {
      val index = codec.dequeueInputBuffer(TIMEOUT_US)
      if (index >= 0) {
        val buffer = codec.getInputBuffer(index)!!
        val size = extractor.readSampleData(buffer, 0)
        if (size < 0) {
          codec.queueInputBuffer(index, 0, 0, 0, MediaCodec.BUFFER_FLAG_END_OF_STREAM)
          inputDone = true
        } else {
          codec.queueInputBuffer(index, 0, size, extractor.sampleTime, 0)
          extractor.advance()
        }
      }
    }
    val index = codec.dequeueOutputBuffer(info, TIMEOUT_US)
    if (index == MediaCodec.INFO_OUTPUT_FORMAT_CHANGED) {
      configure(codec.outputFormat)
      return null
    }
    if (index < 0) return null
    if (info.flags and MediaCodec.BUFFER_FLAG_END_OF_STREAM != 0) outputDone = true
    val buffer = codec.getOutputBuffer(index)!!
    buffer.position(info.offset)
    buffer.limit(info.offset + info.size)
    val shorts = ShortArray(info.size / 2)
    buffer.order(ByteOrder.nativeOrder()).asShortBuffer().get(shorts)
    val presentationUs = info.presentationTimeUs
    codec.releaseOutputBuffer(index, false)
    if (shorts.isEmpty()) return null
    var samples = resampler!!.process(Downmix.fromPcm16(shorts, channels))
    if (skipUnset) {
      // First buffer after a seek: its timestamp says how many samples sit before the requested offset.
      pendingSkip = skipFor(presentationUs)
      skipUnset = false
    }
    if (pendingSkip > 0) {
      val drop = minOf(pendingSkip, samples.size.toLong()).toInt()
      samples = samples.copyOfRange(drop, samples.size)
      pendingSkip -= drop
    }
    return if (samples.isEmpty()) null else samples
  }

  private fun skipFor(presentationUs: Long): Long {
    val earlyUs = startMs * 1000 - presentationUs
    return if (earlyUs <= 0) 0 else (earlyUs * TARGET_RATE / 1_000_000).toLong()
  }

  fun close() {
    try {
      codec?.stop()
    } catch (_: Exception) {}
    codec?.release()
    codec = null
    extractor.release()
  }

  companion object {
    const val TARGET_RATE = 16_000
    private const val TIMEOUT_US = 10_000L
  }
}
