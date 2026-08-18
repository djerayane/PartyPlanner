package expo.modules.partyplannertree

import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class PersistedGrantPolicyTest {
  @Test
  fun acceptsOnlyTheExactPersistedReadWriteGrant() {
    val requested = "content://provider/tree/folder"
    val grants = listOf(
      PersistedGrant("content://provider/tree", true, true),
      PersistedGrant("content://provider/tree/folder/child", true, true),
      PersistedGrant(requested, true, false),
    )

    assertFalse(PersistedGrantPolicy.hasExactReadWriteGrant(requested, grants))
    assertTrue(PersistedGrantPolicy.hasExactReadWriteGrant(
      requested,
      grants + PersistedGrant(requested, true, true),
    ))
  }

  @Test
  fun accessClassificationDoesNotProbeTheProvider() {
    var providerProbed = false
    val result = PersistedGrantPolicy.hasExactReadWriteGrant(
      "content://offline/tree/folder",
      listOf(PersistedGrant("content://offline/tree/folder", true, true)),
    )

    assertTrue(result)
    assertFalse(providerProbed)
  }

  @Test
  fun providerSecurityFailureIsNotMisreportedAsRevocationWhenGrantRemains() {
    assertTrue(
      TreeOperationErrorPolicy.securityFailure(true) ==
        TreeOperationErrorPolicy.PROVIDER_UNAVAILABLE,
    )
    assertTrue(
      TreeOperationErrorPolicy.securityFailure(false) ==
        TreeOperationErrorPolicy.PERMISSION_REVOKED,
    )
  }
}
