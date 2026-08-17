package expo.modules.partyplannershare

import android.app.PendingIntent
import android.content.BroadcastReceiver
import android.content.ClipData
import android.content.Context
import android.content.Intent
import android.content.IntentFilter
import android.content.pm.PackageManager
import android.net.Uri
import androidx.core.content.ContextCompat
import androidx.core.content.FileProvider
import expo.modules.kotlin.Promise
import expo.modules.kotlin.functions.Queues
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import java.io.File

class PartyPlannerShareModule : Module() {
  private val pendingShareListener: (PendingSharePayload) -> Unit = { payload ->
    sendEvent("onShareReceived", payload.toMap())
  }
  private var outgoingSharePromise: Promise? = null
  private var outgoingTargetChosen = false
  private var outgoingTargetReceiver: BroadcastReceiver? = null

  override fun definition() = ModuleDefinition {
    Name("PartyPlannerShareIntent")
    Events("onShareReceived")

    OnCreate {
      PartyPlannerShareStore.addListener(pendingShareListener)
    }

    OnDestroy {
      PartyPlannerShareStore.removeListener(pendingShareListener)
      finishOutgoingShare("cancelled")
    }

    AsyncFunction("getInitialShare") {
      PartyPlannerShareStore.current()?.toMap()
    }

    AsyncFunction("clearInitialShare") { token: String ->
      val clearedCurrent = PartyPlannerShareStore.acknowledge(token)
      consumeAcknowledgedLaunchIntent(token)
      clearedCurrent
    }.runOnQueue(Queues.MAIN)

    AsyncFunction("shareInvitation") { imageUri: String, message: String, promise: Promise ->
      if (outgoingSharePromise != null) {
        promise.reject(
          "E_SHARE_IN_PROGRESS",
          "Un partage est déjà en cours.",
          null
        )
        return@AsyncFunction
      }

      try {
        openInvitationChooser(imageUri, message, promise)
      } catch (error: Exception) {
        finishOutgoingShare(null)
        promise.reject(
          "E_OUTGOING_SHARE",
          "Impossible d’ouvrir le partage.",
          error
        )
      }
    }.runOnQueue(Queues.MAIN)

    OnActivityResult { _, (requestCode) ->
      if (requestCode == OUTGOING_SHARE_REQUEST_CODE && outgoingSharePromise != null) {
        finishOutgoingShare(if (outgoingTargetChosen) "shared" else "cancelled")
      }
    }
  }

  private fun openInvitationChooser(imageUri: String, message: String, promise: Promise) {
    val context = appContext.reactContext
      ?: throw IllegalStateException("React context unavailable")
    val activity = appContext.currentActivity
      ?: throw IllegalStateException("Activity unavailable")
    val parsedUri = Uri.parse(imageUri)
    val file = when (parsedUri.scheme) {
      null -> File(imageUri)
      "file" -> File(parsedUri.path ?: throw IllegalArgumentException("Invalid image URI"))
      else -> throw IllegalArgumentException("Invalid image URI")
    }
    if (!file.isFile) throw IllegalArgumentException("Invitation image unavailable")

    val contentUri = FileProvider.getUriForFile(
      context,
      context.applicationInfo.packageName + ".SharingFileProvider",
      file
    )
    val sendIntent = Intent(Intent.ACTION_SEND).apply {
      type = "image/png"
      putExtra(Intent.EXTRA_STREAM, contentUri)
      putExtra(Intent.EXTRA_TEXT, message)
      clipData = ClipData.newRawUri("invitation", contentUri)
      addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
    }
    context.packageManager.queryIntentActivities(
      sendIntent,
      PackageManager.MATCH_DEFAULT_ONLY
    ).forEach { resolved ->
      context.grantUriPermission(
        resolved.activityInfo.packageName,
        contentUri,
        Intent.FLAG_GRANT_READ_URI_PERMISSION
      )
    }

    val targetAction = "${context.packageName}.PARTYPLANNER_SHARE_TARGET"
    outgoingTargetChosen = false
    outgoingTargetReceiver = object : BroadcastReceiver() {
      override fun onReceive(context: Context?, intent: Intent?) {
        outgoingTargetChosen = true
      }
    }
    ContextCompat.registerReceiver(
      context,
      outgoingTargetReceiver,
      IntentFilter(targetAction),
      ContextCompat.RECEIVER_NOT_EXPORTED
    )
    val targetIntent = Intent(targetAction).setPackage(context.packageName)
    val targetPendingIntent = PendingIntent.getBroadcast(
      context,
      OUTGOING_SHARE_REQUEST_CODE,
      targetIntent,
      PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
    )
    val chooser = Intent.createChooser(
      sendIntent,
      "Partager l’invitation",
      targetPendingIntent.intentSender
    )
    outgoingSharePromise = promise
    activity.startActivityForResult(chooser, OUTGOING_SHARE_REQUEST_CODE)
  }

  private fun finishOutgoingShare(result: String?) {
    val context = appContext.reactContext
    outgoingTargetReceiver?.let { receiver ->
      if (context != null) {
        try {
          context.unregisterReceiver(receiver)
        } catch (_: IllegalArgumentException) {
          // The receiver was already released with the Android activity.
        }
      }
    }
    outgoingTargetReceiver = null
    outgoingTargetChosen = false
    val promise = outgoingSharePromise
    outgoingSharePromise = null
    if (result != null) promise?.resolve(result)
  }

  private fun consumeAcknowledgedLaunchIntent(token: String) {
    val activity = appContext.currentActivity ?: return
    val launchIntent = activity.intent ?: return
    if (launchIntent.getStringExtra(SHARE_TOKEN_EXTRA) != token) return
    activity.intent = Intent(launchIntent).apply {
      action = Intent.ACTION_VIEW
      clipData = null
      data = null
      type = null
      removeExtra(Intent.EXTRA_TEXT)
      removeExtra(Intent.EXTRA_STREAM)
      removeExtra(SHARE_TOKEN_EXTRA)
    }
  }

  companion object {
    private const val OUTGOING_SHARE_REQUEST_CODE = 8525
  }
}
