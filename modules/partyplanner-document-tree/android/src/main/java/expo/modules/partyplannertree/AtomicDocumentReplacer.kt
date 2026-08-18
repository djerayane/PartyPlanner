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
    val providerErrors = mutableListOf<Throwable>()
    files
      .filter { it.name.startsWith(STALE_PREFIX) && STALE_SUFFIXES.any(it.name::endsWith) }
      .forEach { file ->
        val outcome = attemptDocumentOperation { file.delete() }
        if (!outcome.succeeded) failures += "nettoyage de ${file.name} refusé"
        outcome.error?.let(providerErrors::add)
      }
    throwIfFailed(failures, providerErrors)
  }

  fun install(
    existing: ReplaceDocument?,
    temporary: ReplaceDocument,
    canonicalName: String,
  ) {
    val previousName = "$STALE_PREFIX${UUID.randomUUID()}.previous"
    if (existing != null) {
      val staged = attemptDocumentOperation { existing.renameTo(previousName) }
      if (!staged.succeeded) {
        val failures = mutableListOf("préparation de l’ancienne sauvegarde refusée")
        val cleanup = attemptDocumentOperation { temporary.delete() }
        if (!cleanup.succeeded) failures += "nettoyage du fichier temporaire refusé"
        throwDocumentOperationFailure(failures, listOfNotNull(staged.error, cleanup.error))
      }
    }

    val installed = attemptDocumentOperation { temporary.renameTo(canonicalName) }
    if (!installed.succeeded) {
      val failures = mutableListOf("installation de la nouvelle sauvegarde refusée")
      val providerErrors = mutableListOf<Throwable>()
      installed.error?.let(providerErrors::add)
      if (existing != null) {
        val rollback = attemptDocumentOperation { existing.renameTo(canonicalName) }
        if (!rollback.succeeded) failures += "restauration de la sauvegarde canonique refusée"
        rollback.error?.let(providerErrors::add)
      }
      val cleanup = attemptDocumentOperation { temporary.delete() }
      if (!cleanup.succeeded) failures += "nettoyage du fichier temporaire refusé"
      cleanup.error?.let(providerErrors::add)
      throwDocumentOperationFailure(failures, providerErrors)
    }

    if (existing != null) {
      val cleanup = attemptDocumentOperation { existing.delete() }
      if (!cleanup.succeeded) {
        throwDocumentOperationFailure(
          listOf("nettoyage de l’ancienne sauvegarde refusé"),
          listOfNotNull(cleanup.error),
        )
      }
    }
  }

  private fun throwIfFailed(failures: List<String>, providerErrors: List<Throwable>) {
    if (failures.isNotEmpty()) throwDocumentOperationFailure(failures, providerErrors)
  }

  private companion object {
    const val STALE_PREFIX = ".partyplanner-"
    val STALE_SUFFIXES = listOf(".tmp", ".previous")
  }
}

internal class TemporaryDocumentWriter {
  fun write(temporary: ReplaceDocument, writeContent: () -> Unit) {
    try {
      writeContent()
    } catch (primaryError: Exception) {
      val failures = mutableListOf("écriture du fichier temporaire interrompue")
      val providerErrors = mutableListOf<Throwable>(primaryError)
      val cleanup = attemptDocumentOperation { temporary.delete() }
      if (!cleanup.succeeded) failures += "nettoyage du fichier temporaire refusé"
      cleanup.error?.let(providerErrors::add)
      throwDocumentOperationFailure(failures, providerErrors)
    }
  }
}

private fun attemptDocumentOperation(operation: () -> Boolean): DocumentOperationOutcome = try {
  DocumentOperationOutcome(operation(), null)
} catch (error: Exception) {
  DocumentOperationOutcome(false, error)
}

private fun throwDocumentOperationFailure(
  failures: List<String>,
  providerErrors: List<Throwable>,
): Nothing {
  val message = failures.joinToString("; ")
  providerErrors.filterIsInstance<SecurityException>().firstOrNull()?.let { throw it }
  val providerError = providerErrors.firstOrNull()
  if (providerError != null) throw DocumentProviderOperationException(message, providerError)
  throw DocumentReplacementException(message)
}

private data class DocumentOperationOutcome(val succeeded: Boolean, val error: Throwable?)
