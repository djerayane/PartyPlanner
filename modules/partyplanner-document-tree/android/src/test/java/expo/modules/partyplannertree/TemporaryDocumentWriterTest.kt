package expo.modules.partyplannertree

import org.junit.Assert.assertSame
import org.junit.Assert.assertThrows
import org.junit.Assert.assertTrue
import org.junit.Test

class TemporaryDocumentWriterTest {
  @Test
  fun preservesPrimarySecurityExceptionWhenTemporaryDeletionIsRefused() {
    val temporary = FakeTemporaryDocument(deleteResult = false)
    val primary = SecurityException("grant revoked during stream write")

    val error = assertThrows(SecurityException::class.java) {
      TemporaryDocumentWriter().write(temporary) {
        throw primary
      }
    }

    assertSame(primary, error)
    assertTrue(temporary.deleteCalled)
  }

  @Test
  fun prioritizesCleanupSecurityExceptionOverPrimaryProviderFailure() {
    val cleanup = SecurityException("grant revoked during stream cleanup")
    val temporary = FakeTemporaryDocument(deleteError = cleanup)

    val error = assertThrows(SecurityException::class.java) {
      TemporaryDocumentWriter().write(temporary) {
        throw IllegalStateException("provider failed during stream write")
      }
    }

    assertSame(cleanup, error)
    assertTrue(temporary.deleteCalled)
  }

  private class FakeTemporaryDocument(
    private val deleteResult: Boolean = true,
    private val deleteError: Exception? = null,
  ) : ReplaceDocument {
    override val name = ".partyplanner-stream.tmp"
    var deleteCalled = false

    override fun renameTo(name: String): Boolean = false

    override fun delete(): Boolean {
      deleteCalled = true
      deleteError?.let { throw it }
      return deleteResult
    }
  }
}
