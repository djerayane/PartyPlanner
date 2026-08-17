package expo.modules.partyplannershare

import android.app.Activity
import android.content.Context
import android.content.Intent
import android.net.Uri
import android.os.Build
import android.os.Bundle
import expo.modules.core.interfaces.ReactActivityLifecycleListener
import java.util.concurrent.CopyOnWriteArraySet

internal data class PendingSharePayload(
  val text: String?,
  val mimeType: String?,
) {
  fun toMap(): Map<String, String> = buildMap {
    text?.let { put("text", it) }
    mimeType?.let { put("mimeType", it) }
  }
}

internal object PartyPlannerShareStore {
  @Volatile
  private var pending: PendingSharePayload? = null
  private val listeners = CopyOnWriteArraySet<(PendingSharePayload) -> Unit>()

  fun current(): PendingSharePayload? = pending

  fun set(payload: PendingSharePayload) {
    pending = payload
    listeners.forEach { listener -> listener(payload) }
  }

  fun clear() {
    pending = null
  }

  fun addListener(listener: (PendingSharePayload) -> Unit) {
    listeners.add(listener)
  }

  fun removeListener(listener: (PendingSharePayload) -> Unit) {
    listeners.remove(listener)
  }
}

class ShareIntentLifecycleListener(activityContext: Context) :
  ReactActivityLifecycleListener {
  private val applicationContext = activityContext.applicationContext

  override fun onCreate(activity: Activity, savedInstanceState: Bundle?) {
    receive(activity, activity.intent)
  }

  override fun onNewIntent(intent: Intent): Boolean {
    receive(applicationContext, intent)
    return false
  }

  private fun receive(context: Context, intent: Intent?) {
    val payload = parseShareIntent(context, intent) ?: return
    PartyPlannerShareStore.set(payload)
  }

  private fun parseShareIntent(context: Context, intent: Intent?): PendingSharePayload? {
    if (intent?.action != Intent.ACTION_SEND) return null
    val mimeType = intent.type?.substringBefore(';')?.trim()?.lowercase() ?: return null
    if (mimeType !in SUPPORTED_MIME_TYPES) return null

    val directText = intent.getCharSequenceExtra(Intent.EXTRA_TEXT)?.toString()
    val text = if (mimeType == "text/plain") {
      directText
    } else {
      directText ?: sharedStreamUri(intent)?.let { uri -> readSharedText(context, uri) }
    }
    return PendingSharePayload(text = text, mimeType = mimeType)
  }

  private fun sharedStreamUri(intent: Intent): Uri? {
    val stream = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
      intent.getParcelableExtra(Intent.EXTRA_STREAM, Uri::class.java)
    } else {
      @Suppress("DEPRECATION")
      intent.getParcelableExtra(Intent.EXTRA_STREAM)
    }
    return stream ?: intent.clipData?.let { clipData ->
      if (clipData.itemCount > 0) clipData.getItemAt(0).uri else null
    }
  }

  private fun readSharedText(context: Context, uri: Uri): String? = try {
    context.contentResolver.openInputStream(uri)?.bufferedReader(Charsets.UTF_8)?.use { reader ->
      val result = StringBuilder()
      val buffer = CharArray(4096)
      while (result.length < MAX_SHARED_TEXT_LENGTH) {
        val count = reader.read(buffer, 0, minOf(buffer.size, MAX_SHARED_TEXT_LENGTH - result.length))
        if (count < 0) break
        result.append(buffer, 0, count)
      }
      result.toString()
    }
  } catch (_: Exception) {
    null
  }

  companion object {
    private const val MAX_SHARED_TEXT_LENGTH = 1_000_000
    private val SUPPORTED_MIME_TYPES = setOf("text/plain", "text/x-vcard", "text/vcard")
  }
}
