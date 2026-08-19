package expo.modules.partyplannershare

import org.junit.Test

class ShareIntentLifecycleListenerTest {
  @Test
  fun constructionDoesNotRequireAnAttachedActivityContext() {
    ShareIntentLifecycleListener()
  }
}
