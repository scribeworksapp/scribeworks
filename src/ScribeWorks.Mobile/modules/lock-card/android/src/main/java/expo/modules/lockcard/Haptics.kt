package expo.modules.lockcard

import android.content.Context
import android.os.Build
import android.os.VibrationEffect
import android.os.Vibrator
import android.os.VibratorManager

/** D3: one short vibration on start, two on stop, no sound. */
object Haptics {
  fun start(context: Context) = vibrate(context, VibrationEffect.createOneShot(60, VibrationEffect.DEFAULT_AMPLITUDE))

  fun stop(context: Context) = vibrate(context, VibrationEffect.createWaveform(longArrayOf(0, 60, 120, 60), -1))

  private fun vibrate(context: Context, effect: VibrationEffect) {
    val vibrator: Vibrator? =
      if (Build.VERSION.SDK_INT >= 31) context.getSystemService(VibratorManager::class.java)?.defaultVibrator
      else @Suppress("DEPRECATION") context.getSystemService(Context.VIBRATOR_SERVICE) as? Vibrator
    vibrator?.vibrate(effect)
  }
}
