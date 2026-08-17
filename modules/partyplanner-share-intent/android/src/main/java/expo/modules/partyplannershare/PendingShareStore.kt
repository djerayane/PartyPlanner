package expo.modules.partyplannershare

import java.util.concurrent.CopyOnWriteArraySet

internal data class PendingSharePayload(
  val token: String,
  val text: String?,
  val mimeType: String?,
) {
  fun toMap(): Map<String, String> = buildMap {
    put("token", token)
    text?.let { put("text", it) }
    mimeType?.let { put("mimeType", it) }
  }
}

internal class PendingShareStore {
  @Volatile
  private var pending: PendingSharePayload? = null
  private val acknowledgedTokens = LinkedHashSet<String>()
  private val seenTokens = LinkedHashSet<String>()
  private val listeners = CopyOnWriteArraySet<(PendingSharePayload) -> Unit>()

  fun current(): PendingSharePayload? = pending

  @Synchronized
  fun shouldProcess(token: String): Boolean =
    token !in acknowledgedTokens && token !in seenTokens

  fun publish(payload: PendingSharePayload): Boolean {
    val accepted = synchronized(this) {
      if (payload.token in acknowledgedTokens || payload.token in seenTokens) {
        false
      } else {
        remember(seenTokens, payload.token)
        pending = payload
        true
      }
    }
    if (accepted) listeners.forEach { listener -> listener(payload) }
    return accepted
  }

  @Synchronized
  fun acknowledge(token: String): Boolean {
    remember(acknowledgedTokens, token)
    if (pending?.token != token) return false
    pending = null
    return true
  }

  fun addListener(listener: (PendingSharePayload) -> Unit) {
    listeners.add(listener)
  }

  fun removeListener(listener: (PendingSharePayload) -> Unit) {
    listeners.remove(listener)
  }

  private fun remember(tokens: LinkedHashSet<String>, token: String) {
    tokens.add(token)
    while (tokens.size > MAX_REMEMBERED_TOKENS) {
      tokens.remove(tokens.first())
    }
  }

  companion object {
    private const val MAX_REMEMBERED_TOKENS = 64
  }
}

internal val PartyPlannerShareStore = PendingShareStore()
