package org.cairnbrowser.android

import android.content.Context
import kotlinx.serialization.Serializable
import kotlinx.serialization.json.Json
import java.io.File

/** A tab opened on this phone (not one of the computer's pinned tabs). */
@Serializable
data class PhoneTab(
    val id: String,
    val url: String,
    val title: String = "",
    /** When you last looked at it, in epoch milliseconds: tabs left alone go to the archive. */
    val lastActive: Long = System.currentTimeMillis(),
)

/** A tab the archive took, to open again from Settings. */
@Serializable
data class ArchivedTab(val id: String, val url: String, val title: String, val spaceName: String, val archivedAt: Long)

/** Which tab is on screen, and what kind: one of the computer's, one of this phone's, or private. */
data class OpenTab(val tabId: String, val spaceId: String, val kind: Kind, val url: String) {
    enum class Kind { LIBRARY, PHONE, PRIVATE }
}

/** Small files in the app's private storage. Writes go to a temporary file first, then move into place. */
object Files {
    val json = Json { ignoreUnknownKeys = true; encodeDefaults = true }

    fun read(context: Context, name: String): String? = try {
        File(context.filesDir, name).takeIf { it.exists() }?.readText()
    } catch (_: Exception) {
        null
    }

    fun write(context: Context, name: String, text: String) {
        try {
            val target = File(context.filesDir, name)
            val temp = File(context.filesDir, "$name.tmp")
            temp.writeText(text)
            if (!temp.renameTo(target)) {
                target.writeText(text)
                temp.delete()
            }
        } catch (_: Exception) {
            // Out of space: the next write tries again.
        }
    }

    fun remove(context: Context, name: String) {
        File(context.filesDir, name).delete()
    }
}
