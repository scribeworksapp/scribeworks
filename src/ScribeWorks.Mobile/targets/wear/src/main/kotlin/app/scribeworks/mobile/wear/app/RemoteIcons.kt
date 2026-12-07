package app.scribeworks.mobile.wear.app

import androidx.compose.foundation.Canvas
import androidx.compose.foundation.layout.size
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.geometry.CornerRadius
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.StrokeJoin
import androidx.compose.ui.graphics.drawscope.DrawScope
import androidx.compose.ui.graphics.drawscope.Fill
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp

/** The glyphs of the app screen, drawn here because the Wear module carries no icon library. */
enum class RemoteIcon { Pause, Mic, Bookmark, BookmarkFilled, Stop, Check, Close, Dot, Phone, PhoneOff, Warning }

@Composable
fun RemoteIconView(icon: RemoteIcon, color: Color, size: Dp = 20.dp) {
  Canvas(Modifier.size(size)) { drawIcon(icon, color) }
}

private fun DrawScope.drawIcon(icon: RemoteIcon, color: Color) {
  val s = size.minDimension
  val line = Stroke(width = s * 0.1f, cap = StrokeCap.Round, join = StrokeJoin.Round)
  fun p(x: Float, y: Float) = Offset(x * s, y * s)
  when (icon) {
    RemoteIcon.Pause -> {
      drawRoundRect(color, p(0.24f, 0.18f), Size(0.17f * s, 0.64f * s), CornerRadius(0.05f * s))
      drawRoundRect(color, p(0.59f, 0.18f), Size(0.17f * s, 0.64f * s), CornerRadius(0.05f * s))
    }
    RemoteIcon.Stop -> drawRoundRect(color, p(0.2f, 0.2f), Size(0.6f * s, 0.6f * s), CornerRadius(0.1f * s))
    RemoteIcon.Dot -> drawCircle(color, radius = s / 2)
    RemoteIcon.Check -> {
      val path = Path().apply {
        moveTo(0.2f * s, 0.55f * s)
        lineTo(0.42f * s, 0.76f * s)
        lineTo(0.82f * s, 0.26f * s)
      }
      drawPath(path, color, style = line)
    }
    RemoteIcon.Close -> {
      drawLine(color, p(0.22f, 0.22f), p(0.78f, 0.78f), line.width, StrokeCap.Round)
      drawLine(color, p(0.78f, 0.22f), p(0.22f, 0.78f), line.width, StrokeCap.Round)
    }
    RemoteIcon.Bookmark,
    RemoteIcon.BookmarkFilled -> {
      val path = Path().apply {
        moveTo(0.26f * s, 0.1f * s)
        lineTo(0.74f * s, 0.1f * s)
        lineTo(0.74f * s, 0.92f * s)
        lineTo(0.5f * s, 0.72f * s)
        lineTo(0.26f * s, 0.92f * s)
        close()
      }
      drawPath(path, color, style = if (icon == RemoteIcon.BookmarkFilled) Fill else Stroke(s * 0.09f, join = StrokeJoin.Round))
    }
    RemoteIcon.Mic -> {
      drawRoundRect(color, p(0.36f, 0.08f), Size(0.28f * s, 0.5f * s), CornerRadius(0.14f * s))
      drawArc(color, 0f, 180f, false, p(0.22f, 0.3f), Size(0.56f * s, 0.46f * s), style = line)
      drawLine(color, p(0.5f, 0.76f), p(0.5f, 0.92f), line.width, StrokeCap.Round)
    }
    RemoteIcon.Phone,
    RemoteIcon.PhoneOff -> {
      drawRoundRect(color, p(0.3f, 0.08f), Size(0.4f * s, 0.84f * s), CornerRadius(0.1f * s), style = Stroke(s * 0.08f))
      drawLine(color, p(0.45f, 0.78f), p(0.55f, 0.78f), s * 0.08f, StrokeCap.Round)
      if (icon == RemoteIcon.PhoneOff) drawLine(color, p(0.12f, 0.1f), p(0.88f, 0.92f), line.width, StrokeCap.Round)
    }
    RemoteIcon.Warning -> {
      val path = Path().apply {
        moveTo(0.5f * s, 0.1f * s)
        lineTo(0.93f * s, 0.86f * s)
        lineTo(0.07f * s, 0.86f * s)
        close()
      }
      drawPath(path, color, style = Stroke(s * 0.09f, join = StrokeJoin.Round))
      drawLine(color, p(0.5f, 0.4f), p(0.5f, 0.6f), s * 0.09f, StrokeCap.Round)
      drawCircle(color, radius = s * 0.05f, center = p(0.5f, 0.73f))
    }
  }
}
