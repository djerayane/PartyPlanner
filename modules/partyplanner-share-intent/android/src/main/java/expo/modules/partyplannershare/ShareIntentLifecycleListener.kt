package expo.modules.partyplannershare

import android.app.Activity
import android.content.Context
import android.content.Intent
import android.os.Bundle
import expo.modules.core.interfaces.ReactActivityLifecycleListener

class ShareIntentLifecycleListener : ReactActivityLifecycleListener {
  private var applicationContext: Context? = null

  override fun onCreate(activity: Activity, savedInstanceState: Bundle?) {
    applicationContext = activity.applicationContext
    ShareIntentDispatcher.receiveAsync(activity, activity.intent)
  }

  override fun onNewIntent(intent: Intent): Boolean {
    applicationContext?.let { context -> ShareIntentDispatcher.receiveAsync(context, intent) }
    return false
  }

  override fun onDestroy(activity: Activity) {
    applicationContext = null
  }
}
