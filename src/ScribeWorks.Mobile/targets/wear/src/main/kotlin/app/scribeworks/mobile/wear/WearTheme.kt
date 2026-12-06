package app.scribeworks.mobile.wear

import androidx.compose.runtime.Composable
import androidx.compose.ui.graphics.Color
import androidx.wear.compose.material3.ColorScheme
import androidx.wear.compose.material3.MaterialTheme

/** The brand kit's dark tokens on a black ground (the Wear OS quality rule); design/brand and the W1 mock-up. */
object WearColors {
  val Ground = Color(0xFF000000)
  val Ink = Color(0xFFF3EEE7)
  val InkMuted = Color(0xFFA89F95)
  val Button = Color(0xFF2B2623)
  val Signal = Color(0xFFF0643F)
  val SignalInk = Color(0xFF1A0D08)
  val SignalText = Color(0xFFF47A58)
  val SignalSoft = Color(0xFF3A211A)
  val Wait = Color(0xFFE0B24F)
  val Ok = Color(0xFF4CC38A)
  val Bad = Color(0xFFFF7A98)
}

@Composable
fun WearTheme(content: @Composable () -> Unit) {
  MaterialTheme(
    colorScheme =
      ColorScheme(
        background = WearColors.Ground,
        onBackground = WearColors.Ink,
        primary = WearColors.Signal,
        onPrimary = WearColors.SignalInk,
        surfaceContainer = WearColors.Button,
        onSurface = WearColors.Ink,
        onSurfaceVariant = WearColors.InkMuted,
      ),
    content = content,
  )
}
