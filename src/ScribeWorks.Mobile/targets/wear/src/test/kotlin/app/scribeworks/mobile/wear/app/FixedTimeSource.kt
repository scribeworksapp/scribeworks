package app.scribeworks.mobile.wear.app

import androidx.compose.runtime.Composable
import androidx.wear.compose.material3.TimeSource

/** The clock at the top of the screen, fixed so screenshots are the same on every run. */
class FixedTimeSource(private val text: String) : TimeSource {
  @Composable override fun currentTime(): String = text
}
