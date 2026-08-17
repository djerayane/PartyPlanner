package expo.modules.partyplannershare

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

    AsyncFunction("clearInitialShare") {
      PartyPlannerShareStore.clear()
    }
  }
}
