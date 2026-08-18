package expo.modules.partyplannertree

internal data class PersistedGrant(
  val uri: String,
  val canRead: Boolean,
  val canWrite: Boolean,
)

internal object PersistedGrantPolicy {
  fun hasExactReadWriteGrant(requestedUri: String, grants: List<PersistedGrant>): Boolean =
    grants.any { grant ->
      grant.uri == requestedUri && grant.canRead && grant.canWrite
    }
}

internal object TreeOperationErrorPolicy {
  fun securityFailure(hasExactGrant: Boolean): String =
    if (hasExactGrant) PROVIDER_UNAVAILABLE else PERMISSION_REVOKED

  const val PERMISSION_REVOKED = "PERMISSION_REVOKED"
  const val PROVIDER_UNAVAILABLE = "PROVIDER_UNAVAILABLE"
}
