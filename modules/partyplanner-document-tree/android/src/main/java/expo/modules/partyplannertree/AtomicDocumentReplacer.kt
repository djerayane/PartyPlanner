package expo.modules.partyplannertree

import java.util.UUID

internal interface ReplaceDocument {
  val name: String
  fun renameTo(name: String): Boolean
  fun delete(): Boolean
}

internal class DocumentReplacementException(message: String, cause: Throwable? = null) :
  Exception(message, cause)

internal class DocumentProviderOperationException(message: String, cause: Throwable) :
  Exception(message, cause)

internal class AtomicDocumentReplacer {
  fun cleanupStale(files: List<ReplaceDocument>) {
    val failures = mutableListOf<String>()
    var providerError: Throwable? = null
    files
      .filter { it.name.startsWith(STALE_PREFIX) && STALE_SUFFIXES.any(it.name::endsWith) }
      .forEach { file ->
        val outcome = attempt { file.delete() }
        if (!outcome.succeeded) failures += "nettoyage de ${file.name} refusé"
        outcome.error?.let { providerError = providerError ?: it }
      }
    throwIfFailed(failures, providerError)
  }

  fun install(
    existing: ReplaceDocument?,
    temporary: ReplaceDocument,
    canonicalName: String,
  ) {
    val previousName = "$STALE_PREFIX${UUID.randomUUID()}.previous"
    if (existing != null) {
      val staged = attempt { existing.renameTo(previousName) }
      if (!staged.succeeded) {
        val failures = mutableListOf("préparation de l’ancienne sauvegarde refusée")
        val cleanup = attempt { temporary.delete() }
        if (!cleanup.succeeded) failures += "nettoyage du fichier temporaire refusé"
        throwFailure(failures, staged.error ?: cleanup.error)
      }
    }

    val installed = attempt { temporary.renameTo(canonicalName) }
    if (!installed.succeeded) {
      val failures = mutableListOf("installation de la nouvelle sauvegarde refusée")
      var providerError = installed.error
      if (existing != null) {
        val rollback = attempt { existing.renameTo(canonicalName) }
        if (!rollback.succeeded) failures += "restauration de la sauvegarde canonique refusée"
        providerError = providerError ?: rollback.error
      }
      val cleanup = attempt { temporary.delete() }
      if (!cleanup.succeeded) failures += "nettoyage du fichier temporaire refusé"
      providerError = providerError ?: cleanup.error
      throwFailure(failures, providerError)
    }

    if (existing != null) {
      val cleanup = attempt { existing.delete() }
      if (!cleanup.succeeded) {
        throwFailure(
          listOf("nettoyage de l’ancienne sauvegarde refusé"),
          cleanup.error,
        )
      }
    }
  }

  private fun attempt(operation: () -> Boolean): Outcome = try {
    Outcome(operation(), null)
  } catch (error: Exception) {
    Outcome(false, error)
  }

  private fun throwIfFailed(failures: List<String>, providerError: Throwable?) {
    if (failures.isNotEmpty()) throwFailure(failures, providerError)
  }

  private fun throwFailure(failures: List<String>, providerError: Throwable?): Nothing {
    val message = failures.joinToString("; ")
    if (providerError is SecurityException) throw providerError
    if (providerError != null) throw DocumentProviderOperationException(message, providerError)
    throw DocumentReplacementException(message)
  }

  private data class Outcome(val succeeded: Boolean, val error: Throwable?)

  private companion object {
    const val STALE_PREFIX = ".partyplanner-"
    val STALE_SUFFIXES = listOf(".tmp", ".previous")
  }
}
