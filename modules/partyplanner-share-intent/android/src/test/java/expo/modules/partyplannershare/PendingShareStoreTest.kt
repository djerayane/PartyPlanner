package expo.modules.partyplannershare

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class PendingShareStoreTest {
  @Test
  fun acknowledgingOlderTokenPreservesNewerPendingPayload() {
    val store = PendingShareStore()
    val older = PendingSharePayload(token = "share-a", text = "A", mimeType = "text/plain")
    val newer = PendingSharePayload(token = "share-b", text = "B", mimeType = "text/plain")

    assertTrue(store.publish(older))
    assertTrue(store.publish(newer))
    assertFalse(store.acknowledge(older.token))
    assertEquals(newer, store.current())
    assertFalse(store.publish(older))
  }

  @Test
  fun unacknowledgedRecreationDeduplicatesButAcknowledgedReplayIsSuppressed() {
    val store = PendingShareStore()
    val payload = PendingSharePayload(token = "share-a", text = "A", mimeType = "text/plain")

    assertTrue(store.publish(payload))
    assertFalse(store.publish(payload))
    assertEquals(payload, store.current())

    assertTrue(store.acknowledge(payload.token))
    assertNull(store.current())
    assertFalse(store.publish(payload))
  }
}
