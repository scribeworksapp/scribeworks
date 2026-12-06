package expo.modules.sharereferrer

import android.app.Activity
import android.content.Context
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

private const val ANDROID_APP_SCHEME = "android-app"

// The app that started the activity, as { packageName, appLabel }, or null for no referrer, our own app, or any failure.
// Activity.getReferrer() is updated for every intent the activity gets (onCreate and onNewIntent), so reading it when
// a share arrives, not once at startup, names the app behind that share.
internal fun readReferrer(activity: Activity?, context: Context?): Map<String, String>? {
  try {
    val referrer = activity?.referrer ?: return null
    if (referrer.scheme != ANDROID_APP_SCHEME) return null
    val packageName = referrer.host?.takeIf { it.isNotEmpty() } ?: return null
    if (packageName == context?.packageName) return null
    val packages = (context ?: activity).packageManager
    val label = packages.getApplicationLabel(packages.getApplicationInfo(packageName, 0)).toString()
    return mapOf("packageName" to packageName, "appLabel" to label)
  } catch (e: Exception) {
    return null
  }
}

class ShareReferrerModule : Module() {
  override fun definition() = ModuleDefinition {
    Name("ShareReferrer")

    AsyncFunction("getReferrer") {
      readReferrer(appContext.currentActivity, appContext.reactContext)
    }
  }
}
