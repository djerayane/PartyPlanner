package expo.modules.partyplannershare

import android.app.Activity
import android.content.Context
import android.content.Intent
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import expo.modules.core.interfaces.ReactActivityLifecycleListener
import java.util.UUID
import java.util.concurrent.ConcurrentHashMap
import java.util.concurrent.Executors
import java.util.concurrent.RejectedExecutionException
import java.util.concurrent.atomic.AtomicBoolean

internal const val SHARE_TOKEN_EXTRA = "expo.modules.partyplannershare.SHARE_TOKEN"

private data class ShareIntentRequest(
  val token: String,
  val mimeType: String,
  val directText: String?,
  val streamUri: Uri?,
)

class ShareIntentLifecycleListener : ReactActivityLifecycleListener {
  private var applicationContext: Context? = null
  private val worker = Executors.newSingleThreadExecutor()
  private val mainHandler by lazy { Handler(Looper.getMainLooper()) }
  private val inFlightTokens = ConcurrentHashMap.newKeySet<String>()
  private val destroyed = AtomicBoolean(false)

  override fun onCreate(activity: Activity, savedInstanceState: Bundle?) {
    applicationContext = activity.applicationContext
    receiveAsync(activity, activity.intent)
  }

  override fun onNewIntent(intent: Intent): Boolean {
    applicationContext?.let { context -> receiveAsync(context, intent) }
    return false
  }

  override fun onDestroy(activity: Activity) {
    destroyed.set(true)
    applicationContext = null
    inFlightTokens.clear()
    worker.shutdownNow()
  }

  private fun receiveAsync(context: Context, intent: Intent?) {
    val request = createRequest(intent) ?: return
    if (!PartyPlannerShareStore.shouldProcess(request.token)) return
    if (!inFlightTokens.add(request.token)) return
    try {
      worker.execute {
        val payload = parseShareIntent(context, request)
        mainHandler.post {
          inFlightTokens.remove(request.token)
          if (!destroyed.get()) PartyPlannerShareStore.publish(payload)
        }
      }
    } catch (_: RejectedExecutionException) {
      inFlightTokens.remove(request.token)
    }
  }

  private fun createRequest(intent: Intent?): ShareIntentRequest? {
    if (intent?.action != Intent.ACTION_SEND) return null
    val mimeType = intent.type?.substringBefore(';')?.trim()?.lowercase() ?: return null
    if (mimeType !in SUPPORTED_MIME_TYPES) return null
    val token = intent.getStringExtra(SHARE_TOKEN_EXTRA)
      ?: UUID.randomUUID().toString().also { generated ->
        intent.putExtra(SHARE_TOKEN_EXTRA, generated)
      }
    val directText = intent.getCharSequenceExtra(Intent.EXTRA_TEXT)?.toString()
    return ShareIntentRequest(
      token = token,
      mimeType = mimeType,
      directText = directText,
      streamUri = if (mimeType == "text/plain" || directText != null) {
        null
      } else {
        sharedStreamUri(intent)
      },
    )
  }

  private fun parseShareIntent(
    context: Context,
    request: ShareIntentRequest,
  ): PendingSharePayload {
    val text = request.directText
      ?: request.streamUri?.let { uri -> readSharedText(context, uri) }
    return PendingSharePayload(
      token = request.token,
      text = text,
      mimeType = request.mimeType,
    )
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
