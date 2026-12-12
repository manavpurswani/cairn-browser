package org.cairnbrowser.core

import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonNull
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.booleanOrNull
import kotlinx.serialization.json.doubleOrNull

/*
 Loose JSON reading for files people can edit by hand: every accessor returns null for the
 wrong type instead of throwing, the way the Mac's readers treat a bad field.
 */

internal fun parseJson(text: String): JsonElement? = try {
    Json.parseToJsonElement(text)
} catch (_: Exception) {
    null
}

internal operator fun JsonElement?.get(key: String): JsonElement? = (this as? JsonObject)?.get(key)

internal fun JsonElement?.path(path: String): JsonElement? =
    path.split(".").fold(this) { e, k -> e[k] }

internal val JsonElement?.obj: JsonObject? get() = this as? JsonObject
internal val JsonElement?.arr: JsonArray? get() = this as? JsonArray

internal val JsonElement?.str: String?
    get() = (this as? JsonPrimitive)?.takeIf { it.isString }?.content

internal val JsonElement?.num: Double?
    get() = (this as? JsonPrimitive)?.takeIf { !it.isString && it.booleanOrNull == null && this !is JsonNull }?.doubleOrNull

internal val JsonElement?.bool: Boolean?
    get() = (this as? JsonPrimitive)?.takeIf { !it.isString }?.booleanOrNull

/** JavaScript's `slice(0, n)`: cut by UTF-16 units; half a pair left at the end reads as U+FFFD, as on the iPhone. */
fun String.jsPrefix(n: Int): String {
    if (length <= n) return this
    val cut = substring(0, n)
    return if (cut.isNotEmpty() && cut.last().isHighSurrogate()) cut.dropLast(1) + "\uFFFD" else cut
}

/** JavaScript's `trim()`: Unicode white space and the byte-order mark. */
val String.jsTrimmed: String get() = trim { it.isWhitespace() || it == '\uFEFF' || it == '\u00A0' }

fun String.matches(pattern: String, ignoreCase: Boolean = false): Boolean =
    Regex(pattern, if (ignoreCase) setOf(RegexOption.IGNORE_CASE) else emptySet()).containsMatchIn(this)

/** The parts of a web address the readers need, parsed the forgiving way a browser does. */
data class WebAddress(val scheme: String, val host: String, val path: String) {
    companion object {
        private val pattern = Regex("^([a-zA-Z][a-zA-Z0-9+.-]*):(//([^/?#]*))?([^?#]*)")

        fun parse(url: String): WebAddress? {
            val m = pattern.find(url.trim()) ?: return null
            val scheme = m.groupValues[1].lowercase()
            var authority = m.groupValues[3]
            authority = authority.substringAfterLast('@')
            val host = if (authority.startsWith("[")) authority.substringBefore(']') + "]" else authority.substringBefore(':')
            return WebAddress(scheme, host.lowercase(), m.groupValues[4])
        }
    }
}
