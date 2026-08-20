package expo.modules.partyplannershare

import android.app.Activity
import android.content.Intent
import android.os.Bundle

/**
 * Consumes external shares before opening the React host with its normal launcher intent. This
 * prevents Expo Router's linking layer from treating ACTION_SEND as a new application launch.
 */
class ShareReceiverActivity : Activity() {
  override fun onCreate(savedInstanceState: Bundle?) {
    super.onCreate(savedInstanceState)

    ShareIntentDispatcher.receiveAsync(applicationContext, intent)
    val launchIntent = packageManager.getLaunchIntentForPackage(packageName)
    if (launchIntent != null) {
      startActivity(launchIntent.apply {
        addFlags(Intent.FLAG_ACTIVITY_CLEAR_TOP or Intent.FLAG_ACTIVITY_SINGLE_TOP)
      })
    }
    finish()
  }
}
