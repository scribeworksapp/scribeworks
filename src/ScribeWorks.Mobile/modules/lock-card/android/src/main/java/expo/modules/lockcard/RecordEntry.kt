package expo.modules.lockcard

import android.content.ComponentName
import android.content.Context
import android.content.pm.PackageManager

// The opt-in "Record" app-list entry: an activity-alias of StartActivity that is disabled until the person turns it on.
object RecordEntry {
  const val ALIAS_CLASS = "expo.modules.lockcard.RecordEntry"

  // True when the intent that started StartActivity went through the alias, false for a tile launch.
  fun isAliasLaunch(className: String?): Boolean = className == ALIAS_CLASS

  fun isEnabled(context: Context): Boolean =
    context.packageManager.getComponentEnabledSetting(component(context)) ==
      PackageManager.COMPONENT_ENABLED_STATE_ENABLED

  fun setEnabled(context: Context, enabled: Boolean) {
    context.packageManager.setComponentEnabledSetting(
      component(context),
      if (enabled) PackageManager.COMPONENT_ENABLED_STATE_ENABLED else PackageManager.COMPONENT_ENABLED_STATE_DISABLED,
      PackageManager.DONT_KILL_APP,
    )
  }

  private fun component(context: Context) = ComponentName(context.packageName, ALIAS_CLASS)
}
