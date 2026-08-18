package expo.modules.partyplannertree

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertThrows
import org.junit.Assert.assertTrue
import org.junit.Test

class AtomicDocumentReplacerTest {
  @Test
  fun restoresCanonicalWhenInstallingTemporaryFails() {
    val canonical = FakeDocument("partyplanner-latest.json")
    val temporary = FakeDocument(".partyplanner-new.tmp", renameResults = mutableListOf(false))

    val error = assertThrows(DocumentReplacementException::class.java) {
      AtomicDocumentReplacer().install(canonical, temporary, "partyplanner-latest.json")
    }

    assertEquals("partyplanner-latest.json", canonical.name)
    assertTrue(temporary.deleted)
    assertTrue(error.message!!.contains("installation"))
  }

  @Test
  fun surfacesRollbackAndTemporaryCleanupFailures() {
    val canonical = FakeDocument(
      "partyplanner-latest.json",
      renameResults = mutableListOf(true, false),
    )
    val temporary = FakeDocument(
      ".partyplanner-new.tmp",
      renameResults = mutableListOf(false),
      deleteResult = false,
    )

    val error = assertThrows(DocumentReplacementException::class.java) {
      AtomicDocumentReplacer().install(canonical, temporary, "partyplanner-latest.json")
    }

    assertTrue(error.message!!.contains("restauration"))
    assertTrue(error.message!!.contains("temporaire"))
  }

  @Test
  fun surfacesOldDocumentCleanupFailureAfterCanonicalIsInstalled() {
    val canonical = FakeDocument("partyplanner-latest.json", deleteResult = false)
    val temporary = FakeDocument(".partyplanner-new.tmp")

    val error = assertThrows(DocumentReplacementException::class.java) {
      AtomicDocumentReplacer().install(canonical, temporary, "partyplanner-latest.json")
    }

    assertEquals("partyplanner-latest.json", temporary.name)
    assertFalse(temporary.deleted)
    assertTrue(error.message!!.contains("ancienne"))
  }

  @Test
  fun refusesAnotherReplacementWhenStaleCleanupFails() {
    val stale = FakeDocument(".partyplanner-stale.previous", deleteResult = false)
    val files = mutableListOf<ReplaceDocument>(stale)

    assertThrows(DocumentReplacementException::class.java) {
      AtomicDocumentReplacer().cleanupStale(files)
    }
    assertEquals(1, files.size)
    assertEquals(0, stale.renameCalls)
  }

  @Test
  fun preservesProviderFailureClassificationWhileAttemptingRecovery() {
    val canonical = FakeDocument("partyplanner-latest.json")
    val temporary = FakeDocument(
      ".partyplanner-new.tmp",
      renameError = IllegalStateException("provider offline"),
    )

    val error = assertThrows(DocumentProviderOperationException::class.java) {
      AtomicDocumentReplacer().install(canonical, temporary, "partyplanner-latest.json")
    }

    assertEquals("partyplanner-latest.json", canonical.name)
    assertTrue(temporary.deleted)
    assertTrue(error.message!!.contains("installation"))
  }

  @Test
  fun preservesSecurityExceptionClassificationWhileAttemptingRecovery() {
    val canonical = FakeDocument("partyplanner-latest.json")
    val temporary = FakeDocument(
      ".partyplanner-new.tmp",
      renameError = SecurityException("grant revoked"),
    )

    assertThrows(SecurityException::class.java) {
      AtomicDocumentReplacer().install(canonical, temporary, "partyplanner-latest.json")
    }

    assertEquals("partyplanner-latest.json", canonical.name)
    assertTrue(temporary.deleted)
  }

  @Test
  fun preservesSecurityExceptionFromOldDocumentCleanup() {
    val canonical = FakeDocument(
      "partyplanner-latest.json",
      deleteError = SecurityException("grant revoked during delete"),
    )
    val temporary = FakeDocument(".partyplanner-new.tmp")

    assertThrows(SecurityException::class.java) {
      AtomicDocumentReplacer().install(canonical, temporary, "partyplanner-latest.json")
    }

    assertEquals("partyplanner-latest.json", temporary.name)
  }

  private class FakeDocument(
    override var name: String,
    private val renameResults: MutableList<Boolean> = mutableListOf(),
    private val deleteResult: Boolean = true,
    private var renameError: Exception? = null,
    private var deleteError: Exception? = null,
  ) : ReplaceDocument {
    var deleted = false
    var renameCalls = 0

    override fun renameTo(name: String): Boolean {
      renameCalls += 1
      renameError?.let { error ->
        renameError = null
        throw error
      }
      val result = if (renameResults.isEmpty()) true else renameResults.removeAt(0)
      if (result) this.name = name
      return result
    }

    override fun delete(): Boolean {
      deleteError?.let { error ->
        deleteError = null
        throw error
      }
      if (deleteResult) deleted = true
      return deleteResult
    }
  }
}
