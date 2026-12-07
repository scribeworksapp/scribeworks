package expo.modules.lockcard.watch

import android.content.Context
import android.util.Log
import com.google.android.gms.wearable.PutDataRequest
import com.google.android.gms.wearable.Wearable

/** The one Data Layer call the publisher makes, so a JVM test can fake it. Must only enqueue, never wait. */
fun interface DataItemWriter {
  fun put(context: Context, path: String, bytes: ByteArray)
}

/** Writes the item through the Wearable DataClient, urgent, with a failure listener that logs. */
object WearableDataItemWriter : DataItemWriter {
  override fun put(context: Context, path: String, bytes: ByteArray) {
    val request = PutDataRequest.create(path).setData(bytes).setUrgent()
    Wearable.getDataClient(context).putDataItem(request)
      .addOnFailureListener { e -> Log.w(TAG, "Data Layer put failed", e) }
  }

  private const val TAG = "DataLayerStatePublisher"
}

/**
 * Sends each C1 state to the watches as a DataItem at [WatchProtocol.STATE_PATH]. Every state carries a fresh
 * `sentAtMs`, so equal states still change the item. Runs inside [WatchStateSender]'s lock: it only enqueues.
 */
class DataLayerStatePublisher(
  private val writer: DataItemWriter = WearableDataItemWriter,
) : WatchStatePublisher {
  override fun publish(context: Context, state: WatchState) {
    try {
      writer.put(context, WatchProtocol.STATE_PATH, WatchProtocol.encodeState(state))
    } catch (e: Exception) {
      Log.w("DataLayerStatePublisher", "Could not publish the watch state", e)
    }
  }
}
