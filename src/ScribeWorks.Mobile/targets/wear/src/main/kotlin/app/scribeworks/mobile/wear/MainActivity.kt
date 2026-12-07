package app.scribeworks.mobile.wear

import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent

class MainActivity : ComponentActivity() {
  override fun onCreate(savedInstanceState: Bundle?) {
    super.onCreate(savedInstanceState)
    val link = PhoneLinks.get(this)
    setContent { WearTheme { WearScreen(link) } }
  }
}
