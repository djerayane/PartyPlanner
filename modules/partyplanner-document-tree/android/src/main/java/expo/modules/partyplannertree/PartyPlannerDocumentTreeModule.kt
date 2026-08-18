package expo.modules.partyplannertree

import android.app.Activity
import android.content.Intent
import android.net.Uri
import android.provider.DocumentsContract
import android.provider.OpenableColumns
import androidx.documentfile.provider.DocumentFile
import expo.modules.kotlin.Promise
import expo.modules.kotlin.functions.Queues
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import java.io.FileNotFoundException
import java.util.UUID

class PartyPlannerDocumentTreeModule : Module() {
  private var treePromise: Promise? = null
  private var restorePromise: Promise? = null

  override fun definition() = ModuleDefinition {
    Name("PartyPlannerDocumentTree")

    AsyncFunction("chooseTree") { promise: Promise ->
      val activity = appContext.currentActivity
      if (activity == null) {
        reject(promise, PROVIDER_UNAVAILABLE, "Le sélecteur de dossiers est indisponible.")
        return@AsyncFunction
      }
      if (treePromise != null) {
        reject(promise, PROVIDER_UNAVAILABLE, "Un choix de dossier est déjà en cours.")
        return@AsyncFunction
      }
      treePromise = promise
      try {
        val intent = Intent(Intent.ACTION_OPEN_DOCUMENT_TREE).apply {
          addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
          addFlags(Intent.FLAG_GRANT_WRITE_URI_PERMISSION)
          addFlags(Intent.FLAG_GRANT_PERSISTABLE_URI_PERMISSION)
          addFlags(Intent.FLAG_GRANT_PREFIX_URI_PERMISSION)
        }
        activity.startActivityForResult(intent, TREE_REQUEST_CODE)
      } catch (error: Exception) {
        treePromise = null
        reject(promise, PROVIDER_UNAVAILABLE, "Impossible d’ouvrir le sélecteur de dossiers.", error)
      }
    }.runOnQueue(Queues.MAIN)

    AsyncFunction("chooseRestoreFile") { promise: Promise ->
      val activity = appContext.currentActivity
      if (activity == null) {
        reject(promise, PROVIDER_UNAVAILABLE, "Le sélecteur de fichiers est indisponible.")
        return@AsyncFunction
      }
      if (restorePromise != null) {
        reject(promise, PROVIDER_UNAVAILABLE, "Un choix de fichier est déjà en cours.")
        return@AsyncFunction
      }
      restorePromise = promise
      try {
        val intent = Intent(Intent.ACTION_OPEN_DOCUMENT).apply {
          addCategory(Intent.CATEGORY_OPENABLE)
          type = "application/json"
          addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
        }
        activity.startActivityForResult(intent, RESTORE_REQUEST_CODE)
      } catch (error: Exception) {
        restorePromise = null
        reject(promise, PROVIDER_UNAVAILABLE, "Impossible d’ouvrir le sélecteur de fichiers.", error)
      }
    }.runOnQueue(Queues.MAIN)

    AsyncFunction("hasAccess") { treeUri: String, promise: Promise ->
      try {
        promise.resolve(hasTreeAccess(parseTreeUri(treeUri)))
      } catch (error: IllegalArgumentException) {
        reject(promise, INVALID_URI, "Le dossier sélectionné est invalide.", error)
      } catch (error: Exception) {
        reject(promise, PROVIDER_UNAVAILABLE, "Impossible de vérifier l’autorisation du dossier.", error)
      }
    }

    AsyncFunction("listPersistedTreeUris") { promise: Promise ->
      try {
        promise.resolve(persistedTreeUris())
      } catch (error: Exception) {
        reject(promise, PROVIDER_UNAVAILABLE, "Impossible de lire les autorisations de dossiers.", error)
      }
    }

    AsyncFunction("releasePersistableUriPermission") { treeUri: String, promise: Promise ->
      try {
        releaseTree(parseTreeUri(treeUri))
        promise.resolve()
      } catch (error: IllegalArgumentException) {
        reject(promise, INVALID_URI, "Le dossier sélectionné est invalide.", error)
      } catch (error: Exception) {
        reject(promise, PROVIDER_UNAVAILABLE, "Impossible de libérer l’autorisation du dossier.", error)
      }
    }

    AsyncFunction("writeAtomic") { treeUri: String, fileName: String, content: String, promise: Promise ->
      try {
        writeAtomic(parseTreeUri(treeUri), validateFileName(fileName), content)
        promise.resolve()
      } catch (error: DocumentProviderOperationException) {
        reject(promise, PROVIDER_UNAVAILABLE, error.message ?: "Le fournisseur de documents est indisponible.", error)
      } catch (error: DocumentReplacementException) {
        reject(promise, WRITE_FAILED, error.message ?: "Impossible de remplacer la sauvegarde.", error)
      } catch (error: SecurityException) {
        rejectTreeSecurity(promise, treeUri, error)
      } catch (error: IllegalArgumentException) {
        reject(promise, INVALID_URI, "Le dossier sélectionné est invalide.", error)
      } catch (error: FileNotFoundException) {
        reject(promise, PROVIDER_UNAVAILABLE, "Le fournisseur de documents est indisponible.", error)
      } catch (error: Exception) {
        reject(promise, PROVIDER_UNAVAILABLE, "Le fournisseur de documents est indisponible.", error)
      }
    }

    AsyncFunction("listRecoveryFiles") { treeUri: String, promise: Promise ->
      try {
        val files = requireTree(parseTreeUri(treeUri)).listFiles()
          .filter { it.isFile && it.name?.startsWith(RECOVERY_PREFIX) == true }
          .mapNotNull { file ->
            val name = file.name ?: return@mapNotNull null
            mapOf<String, Any>(
              "uri" to file.uri.toString(),
              "name" to name,
              "modifiedAt" to file.lastModified().toDouble(),
            )
          }
        promise.resolve(files)
      } catch (error: SecurityException) {
        rejectTreeSecurity(promise, treeUri, error)
      } catch (error: IllegalArgumentException) {
        reject(promise, INVALID_URI, "Le dossier sélectionné est invalide.", error)
      } catch (error: Exception) {
        reject(promise, PROVIDER_UNAVAILABLE, "Impossible de lire le dossier sélectionné.", error)
      }
    }

    AsyncFunction("listLatestFiles") { treeUri: String, promise: Promise ->
      try {
        val files = requireTree(parseTreeUri(treeUri)).listFiles()
          .filter { file ->
            file.isFile && file.name?.let { name ->
              name == LEGACY_LATEST_NAME || name.startsWith(LATEST_PREFIX)
            } == true
          }
          .mapNotNull { file ->
            val name = file.name ?: return@mapNotNull null
            mapOf<String, Any>(
              "uri" to file.uri.toString(),
              "name" to name,
              "modifiedAt" to file.lastModified().toDouble(),
            )
          }
        promise.resolve(files)
      } catch (error: SecurityException) {
        rejectTreeSecurity(promise, treeUri, error)
      } catch (error: IllegalArgumentException) {
        reject(promise, INVALID_URI, "Le dossier sélectionné est invalide.", error)
      } catch (error: Exception) {
        reject(promise, PROVIDER_UNAVAILABLE, "Impossible de lire le dossier sélectionné.", error)
      }
    }

    AsyncFunction("deleteFile") { treeUri: String, fileUri: String, promise: Promise ->
      try {
        val requested = parseDocumentUri(fileUri)
        val file = requireTree(parseTreeUri(treeUri)).listFiles()
          .firstOrNull { it.uri == requested }
          ?: throw IllegalArgumentException("Document outside selected tree")
        if (!file.delete()) throw DocumentReplacementException("Le fournisseur a refusé la suppression.")
        promise.resolve()
      } catch (error: DocumentReplacementException) {
        reject(promise, WRITE_FAILED, "Impossible de supprimer une ancienne sauvegarde.", error)
      } catch (error: SecurityException) {
        rejectTreeSecurity(promise, treeUri, error)
      } catch (error: IllegalArgumentException) {
        reject(promise, INVALID_URI, "Le fichier de sauvegarde est invalide.", error)
      } catch (error: Exception) {
        reject(promise, PROVIDER_UNAVAILABLE, "Le fournisseur de documents est indisponible.", error)
      }
    }

    AsyncFunction("readFile") { fileUri: String, promise: Promise ->
      try {
        val uri = parseDocumentUri(fileUri)
        val context = appContext.reactContext
          ?: throw FileNotFoundException("React context unavailable")
        val content = context.contentResolver.openInputStream(uri)
          ?.bufferedReader(Charsets.UTF_8)
          ?.use { it.readText() }
          ?: throw FileNotFoundException("Document unavailable")
        promise.resolve(content)
      } catch (error: SecurityException) {
        reject(promise, PERMISSION_REVOKED, "L’accès au fichier sélectionné a été retiré.", error)
      } catch (error: IllegalArgumentException) {
        reject(promise, INVALID_URI, "Le fichier sélectionné est invalide.", error)
      } catch (error: Exception) {
        reject(promise, PROVIDER_UNAVAILABLE, "Impossible de lire le fichier sélectionné.", error)
      }
    }

    OnActivityResult { _, (requestCode, resultCode, data) ->
      when (requestCode) {
        TREE_REQUEST_CODE -> finishTreeChoice(resultCode, data)
        RESTORE_REQUEST_CODE -> finishRestoreChoice(resultCode, data)
      }
    }

    OnDestroy {
      treePromise?.let {
        reject(it, PROVIDER_UNAVAILABLE, "Le choix du dossier a été interrompu.")
      }
      restorePromise?.let {
        reject(it, PROVIDER_UNAVAILABLE, "Le choix du fichier a été interrompu.")
      }
      treePromise = null
      restorePromise = null
    }
  }

  private fun finishTreeChoice(resultCode: Int, data: Intent?) {
    val promise = treePromise ?: return
    treePromise = null
    if (resultCode != Activity.RESULT_OK) {
      promise.resolve(null)
      return
    }
    try {
      val uri = data?.data ?: throw IllegalArgumentException("Missing tree URI")
      if (uri.scheme != "content" || !DocumentsContract.isTreeUri(uri)) {
        throw IllegalArgumentException("Invalid tree URI")
      }
      val context = appContext.reactContext
        ?: throw FileNotFoundException("React context unavailable")
      val grantedFlags = (data.flags and (
        Intent.FLAG_GRANT_READ_URI_PERMISSION or Intent.FLAG_GRANT_WRITE_URI_PERMISSION
      ))
      if (grantedFlags and Intent.FLAG_GRANT_READ_URI_PERMISSION == 0 ||
        grantedFlags and Intent.FLAG_GRANT_WRITE_URI_PERMISSION == 0
      ) throw SecurityException("Read and write permission required")
      context.contentResolver.takePersistableUriPermission(uri, grantedFlags)
      promise.resolve(uri.toString())
    } catch (error: SecurityException) {
      reject(promise, PERMISSION_REVOKED, "Le dossier n’accorde pas un accès durable.", error)
    } catch (error: IllegalArgumentException) {
      reject(promise, INVALID_URI, "Le dossier sélectionné est invalide.", error)
    } catch (error: Exception) {
      reject(promise, PROVIDER_UNAVAILABLE, "Le fournisseur de documents est indisponible.", error)
    }
  }

  private fun finishRestoreChoice(resultCode: Int, data: Intent?) {
    val promise = restorePromise ?: return
    restorePromise = null
    if (resultCode != Activity.RESULT_OK) {
      promise.resolve(null)
      return
    }
    try {
      val uri = data?.data ?: throw IllegalArgumentException("Missing document URI")
      parseDocumentUri(uri.toString())
      promise.resolve(mapOf(
        "uri" to uri.toString(),
        "name" to displayName(uri),
      ))
    } catch (error: SecurityException) {
      reject(promise, PERMISSION_REVOKED, "Le fichier n’est plus accessible.", error)
    } catch (error: IllegalArgumentException) {
      reject(promise, INVALID_URI, "Le fichier sélectionné est invalide.", error)
    } catch (error: Exception) {
      reject(promise, PROVIDER_UNAVAILABLE, "Le fournisseur de documents est indisponible.", error)
    }
  }

  private fun parseTreeUri(value: String): Uri {
    val uri = Uri.parse(value)
    if (uri.scheme != "content" || !DocumentsContract.isTreeUri(uri)) {
      throw IllegalArgumentException("Invalid tree URI")
    }
    return uri
  }

  private fun parseDocumentUri(value: String): Uri {
    val uri = Uri.parse(value)
    if (uri.scheme != "content") throw IllegalArgumentException("Invalid document URI")
    return uri
  }

  private fun validateFileName(value: String): String {
    if (value.isBlank() || value.contains('/') || value.contains('\\')) {
      throw IllegalArgumentException("Invalid file name")
    }
    return value
  }

  private fun persistedGrants(): List<PersistedGrant> {
    val context = appContext.reactContext
      ?: throw FileNotFoundException("React context unavailable")
    return context.contentResolver.persistedUriPermissions.map { permission ->
      PersistedGrant(
        permission.uri.toString(),
        permission.isReadPermission,
        permission.isWritePermission,
      )
    }
  }

  private fun persistedTreeUris(): List<String> {
    val context = appContext.reactContext
      ?: throw FileNotFoundException("React context unavailable")
    return context.contentResolver.persistedUriPermissions
      .map { it.uri }
      .filter(DocumentsContract::isTreeUri)
      .map(Uri::toString)
      .distinct()
  }

  private fun hasTreeAccess(uri: Uri): Boolean =
    PersistedGrantPolicy.hasExactReadWriteGrant(uri.toString(), persistedGrants())

  private fun releaseTree(uri: Uri) {
    val context = appContext.reactContext
      ?: throw FileNotFoundException("React context unavailable")
    val permission = context.contentResolver.persistedUriPermissions
      .firstOrNull { it.uri == uri }
      ?: return
    var flags = 0
    if (permission.isReadPermission) flags = flags or Intent.FLAG_GRANT_READ_URI_PERMISSION
    if (permission.isWritePermission) flags = flags or Intent.FLAG_GRANT_WRITE_URI_PERMISSION
    if (flags != 0) context.contentResolver.releasePersistableUriPermission(uri, flags)
  }

  private fun requireTree(uri: Uri): DocumentFile {
    if (!hasTreeAccess(uri)) throw SecurityException("Persisted permission unavailable")
    val context = appContext.reactContext
      ?: throw FileNotFoundException("React context unavailable")
    return DocumentFile.fromTreeUri(context, uri)
      ?: throw FileNotFoundException("Tree unavailable")
  }

  private fun writeAtomic(treeUri: Uri, fileName: String, content: String) {
    val context = appContext.reactContext
      ?: throw FileNotFoundException("React context unavailable")
    val tree = requireTree(treeUri)
    val replacer = AtomicDocumentReplacer()
    replacer.cleanupStale(tree.listFiles().map(::DocumentFileHandle))
    val temporaryName = ".partyplanner-${UUID.randomUUID()}.tmp"
    val temporary = tree.createFile(JSON_MIME_TYPE, temporaryName)
      ?: throw FileNotFoundException("Unable to create temporary document")
    try {
      context.contentResolver.openOutputStream(temporary.uri, "wt")?.use { stream ->
        stream.write(content.toByteArray(Charsets.UTF_8))
        stream.flush()
      } ?: throw FileNotFoundException("Unable to open temporary document")
    } catch (error: Exception) {
      val cleaned = try {
        temporary.delete()
      } catch (_: Exception) {
        false
      }
      if (!cleaned) {
        throw DocumentProviderOperationException(
          "Écriture interrompue et nettoyage du fichier temporaire refusé.",
          error,
        )
      }
      throw error
    }
    replacer.install(
      tree.findFile(fileName)?.let(::DocumentFileHandle),
      DocumentFileHandle(temporary),
      fileName,
    )
  }

  private fun rejectTreeSecurity(promise: Promise, treeUri: String, error: SecurityException) {
    val hasGrant = try {
      hasTreeAccess(parseTreeUri(treeUri))
    } catch (_: Exception) {
      true
    }
    val code = TreeOperationErrorPolicy.securityFailure(hasGrant)
    val message = if (code == PERMISSION_REVOKED) {
      "L’accès au dossier sélectionné a été retiré."
    } else {
      "Le fournisseur de documents est indisponible."
    }
    reject(promise, code, message, error)
  }

  private class DocumentFileHandle(private val document: DocumentFile) : ReplaceDocument {
    override val name: String
      get() = document.name ?: ""

    override fun renameTo(name: String): Boolean = document.renameTo(name)

    override fun delete(): Boolean = document.delete()
  }

  private fun displayName(uri: Uri): String {
    val context = appContext.reactContext ?: return "sauvegarde.json"
    return context.contentResolver.query(
      uri,
      arrayOf(OpenableColumns.DISPLAY_NAME),
      null,
      null,
      null,
    )?.use { cursor ->
      if (cursor.moveToFirst()) cursor.getString(0) else null
    } ?: "sauvegarde.json"
  }

  private fun reject(
    promise: Promise,
    code: String,
    message: String,
    cause: Throwable? = null,
  ) {
    promise.reject(code, message, cause)
  }

  companion object {
    private const val TREE_REQUEST_CODE = 7310
    private const val RESTORE_REQUEST_CODE = 7311
    private const val JSON_MIME_TYPE = "application/json"
    private const val RECOVERY_PREFIX = "partyplanner-recovery-"
    private const val LATEST_PREFIX = "partyplanner-latest-"
    private const val LEGACY_LATEST_NAME = "partyplanner-latest.json"
    private const val PERMISSION_REVOKED = "PERMISSION_REVOKED"
    private const val PROVIDER_UNAVAILABLE = "PROVIDER_UNAVAILABLE"
    private const val WRITE_FAILED = "WRITE_FAILED"
    private const val INVALID_URI = "INVALID_URI"
  }
}
