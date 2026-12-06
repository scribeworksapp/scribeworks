package expo.modules.lockcard

import android.content.Context
import androidx.work.Constraints
import androidx.work.ExistingWorkPolicy
import androidx.work.NetworkType
import androidx.work.OneTimeWorkRequestBuilder
import androidx.work.WorkManager
import java.util.concurrent.TimeUnit

/** Enqueues the one unique worker window. Split from [WorkerWindows] so the name, policy and constraints are testable on the JVM. */
fun interface WindowEnqueuer {
  fun enqueueUnique(name: String, replace: Boolean, spec: WindowConstraintSpec)
}

/** C1 `schedule`: one WorkManager job at a time; a new call replaces the one waiting. */
object WorkerWindows {
  const val UNIQUE_NAME = "locked-sync-window"

  fun schedule(context: Context, reason: String, delayMs: Long) {
    schedule(WorkManagerEnqueuer(context.applicationContext), reason, delayMs)
  }

  internal fun schedule(enqueuer: WindowEnqueuer, reason: String, delayMs: Long) {
    enqueuer.enqueueUnique(UNIQUE_NAME, true, WindowConstraintSpec.forReason(reason, delayMs))
  }

  private class WorkManagerEnqueuer(private val context: Context) : WindowEnqueuer {
    override fun enqueueUnique(name: String, replace: Boolean, spec: WindowConstraintSpec) {
      val constraints = Constraints.Builder()
        .setRequiredNetworkType(
          if (spec.network == WindowConstraintSpec.Network.UNMETERED) NetworkType.UNMETERED else NetworkType.CONNECTED
        )
        .setRequiresCharging(spec.requiresCharging)
        .build()
      val request = OneTimeWorkRequestBuilder<SyncWindowWorker>()
        .setConstraints(constraints)
        .setInitialDelay(spec.delayMs, TimeUnit.MILLISECONDS)
        .build()
      WorkManager.getInstance(context).enqueueUniqueWork(
        name,
        if (replace) ExistingWorkPolicy.REPLACE else ExistingWorkPolicy.KEEP,
        request,
      )
    }
  }
}
