package expo.modules.partyplannershare

import android.content.Intent
import expo.modules.kotlin.functions.Queues
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

class PartyPlannerShareModule : Module() {
  private val pendingShareListener: (PendingSharePayload) -> Unit = { payload ->
    sendEvent("onShareReceived", payload.toMap())
  }

  override fun definition() = ModuleDefinition {
    Name("PartyPlannerShareIntent")
    Events("onShareReceived")

    OnCreate {
      PartyPlannerShareStore.addListener(pendingShareListener)
    }

    OnDestroy {
      PartyPlannerShareStore.removeListener(pendingShareListener)
    }

    AsyncFunction("getInitialShare") {
      PartyPlannerShareStore.current()?.toMap()
    }

    AsyncFunction("clearInitialShare") { token: String ->
      val clearedCurrent = PartyPlannerShareStore.acknowledge(token)
      consumeAcknowledgedLaunchIntent(token)
      clearedCurrent
    }.runOnQueue(Queues.MAIN)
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
}
