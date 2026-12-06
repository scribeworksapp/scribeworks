package expo.modules.lockcard

import android.content.Context
import androidx.work.CoroutineWorker
import androidx.work.WorkerParameters

/** Shell. TODO: opens a worker window through Windows.openWorker and runs the headless JS task until it closes. */
class SyncWindowWorker(context: Context, params: WorkerParameters) : CoroutineWorker(context, params) {
  override suspend fun doWork(): Result = Result.success()
}
