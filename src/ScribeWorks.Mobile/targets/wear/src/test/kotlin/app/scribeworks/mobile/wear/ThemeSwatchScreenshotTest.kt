package app.scribeworks.mobile.wear

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.size
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.test.junit4.createComposeRule
import androidx.compose.ui.test.onRoot
import androidx.compose.ui.unit.dp
import androidx.test.ext.junit.runners.AndroidJUnit4
import androidx.wear.compose.material3.MaterialTheme
import androidx.wear.compose.material3.Text
import com.github.takahirom.roborazzi.captureRoboImage
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.annotation.Config
import org.robolectric.annotation.GraphicsMode

/**
 * Proves the screenshot pipeline: it renders a fixed swatch of the theme's colours and type (never a real screen), so the
 * PNG in the wear-screenshots artifact only changes when the theme does.
 */
@RunWith(AndroidJUnit4::class)
@GraphicsMode(GraphicsMode.Mode.NATIVE)
@Config(sdk = [34], qualifiers = "w192dp-h192dp-round-xhdpi")
class ThemeSwatchScreenshotTest {
  @get:Rule val composeRule = createComposeRule()

  @Test
  fun renders_the_theme_swatch() {
    composeRule.setContent { WearTheme { ThemeSwatch() } }
    composeRule.onRoot().captureRoboImage("build/outputs/roborazzi/theme-swatch.png")
  }
}

@Composable
private fun ThemeSwatch() {
  val colors =
    listOf(
      WearColors.Signal,
      WearColors.SignalText,
      WearColors.SignalSoft,
      WearColors.Button,
      WearColors.Wait,
      WearColors.Ok,
      WearColors.Bad,
    )
  Column(
    modifier = Modifier.fillMaxSize().background(MaterialTheme.colorScheme.background),
    horizontalAlignment = Alignment.CenterHorizontally,
    verticalArrangement = androidx.compose.foundation.layout.Arrangement.Center,
  ) {
    Text("Recording", color = MaterialTheme.colorScheme.onBackground, style = MaterialTheme.typography.titleMedium)
    Text("12:34", color = MaterialTheme.colorScheme.onBackground, style = MaterialTheme.typography.numeralMedium)
    Text("2 bookmarks", color = MaterialTheme.colorScheme.onSurfaceVariant, style = MaterialTheme.typography.bodySmall)
    Box(Modifier.height(8.dp))
    Row { colors.forEach { Box(Modifier.size(20.dp).background(it)) } }
  }
}
