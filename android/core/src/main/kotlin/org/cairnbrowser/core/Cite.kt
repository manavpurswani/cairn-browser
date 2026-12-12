package org.cairnbrowser.core

import kotlinx.serialization.Serializable
import java.time.Instant
import java.time.LocalDate
import java.time.LocalDateTime
import java.time.ZoneId
import java.time.ZoneOffset

/*
 A page as a reference, in APA (7th) or MLA (9th) style: the desktop's src/shared/cite.ts,
 checked against the same fixtures as the iPhone. Built from what the page says about itself
 (page-meta.js). Dates are read when they're ISO 8601; anything else counts as no date.
 */

@Serializable
data class PageMeta(
    val title: String,
    val site: String,
    val url: String,
    /** "Jane Doe" or "Jane Doe, John Roe"; empty when the page names nobody. */
    val author: String,
    /** The date the page gives, as written; empty when none. */
    val published: String,
)

object Cite {
    private val MONTHS = listOf("January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December")
    private val MLA_MONTHS = listOf("Jan.", "Feb.", "Mar.", "Apr.", "May", "June", "July", "Aug.", "Sept.", "Oct.", "Nov.", "Dec.")
    private val DATE = Regex("""^(\d{4})-(\d{2})-(\d{2})(?:T(\d{2}):(\d{2})(?::(\d{2})(?:\.(\d{1,9}))?)?(Z|[+-]\d{2}:\d{2})?)?$""")

    /**
     * An ISO 8601 date the way JavaScript's Date reads it: a bare date is UTC midnight,
     * a date and time without an offset is local time.
     */
    internal fun parseDate(text: String, zone: ZoneId = ZoneId.systemDefault()): Instant? {
        val m = DATE.find(text.jsTrimmed) ?: return null
        val g = m.groups
        val hasTime = g[4] != null
        return try {
            val local = LocalDateTime.of(
                g[1]!!.value.toInt(), g[2]!!.value.toInt(), g[3]!!.value.toInt(),
                g[4]?.value?.toInt() ?: 0, g[5]?.value?.toInt() ?: 0, g[6]?.value?.toInt() ?: 0,
            )
            val at = when {
                !hasTime -> ZoneOffset.UTC
                g[8] == null -> zone
                g[8]!!.value == "Z" -> ZoneOffset.UTC
                else -> ZoneOffset.of(g[8]!!.value)
            }
            local.atZone(at).toInstant()
        } catch (_: Exception) {
            null // February 30th, hour 24 and the like
        }
    }

    private const val GROUP_WORDS = """\b(contributors|staff|team|editors?|editorial|newsroom|press|inc|ltd|llc|university|institute|association|foundation|society|department|office|agency|organi[sz]ation|news)\b"""

    private fun words(s: String) = Regex("""\s+""").split(s)

    /** A group, not a person ("BBC News Staff"): written as is. */
    private fun isGroup(name: String) = name.matches(GROUP_WORDS, ignoreCase = true) ||
        words(name).any { it.matches("^[a-z]") && !it.matches("^(de|da|van|von|der|la|le|du|di|bin|al)$") }

    private fun names(author: String): List<String> {
        val a = author.jsTrimmed
        if (a.isEmpty() || a.matches("^https?:", ignoreCase = true)) return emptyList()
        if (isGroup(author)) return listOf(a)
        return Regex("""\s*(?:,|;|\band\b|&)\s*""").split(author)
            .map { it.jsTrimmed }
            .filter { it.isNotEmpty() && !it.matches("^https?:", ignoreCase = true) && words(it).size <= 5 }
    }

    private fun initial(w: String) = if (w.isEmpty()) "" else w.substring(0, Character.charCount(w.codePointAt(0))).uppercase()

    /** "Jane Q. Doe" -> "Doe, J. Q." */
    private fun apaName(full: String): String {
        val parts = words(full)
        if (parts.size == 1 || isGroup(full)) return full
        return "${parts.last()}, " + parts.dropLast(1).joinToString(" ") { "${initial(it)}." }
    }

    /** "Jane Doe" -> "Doe, Jane" */
    private fun mlaName(full: String): String {
        val parts = words(full)
        if (parts.size == 1 || isGroup(full)) return full
        return "${parts.last()}, " + parts.dropLast(1).joinToString(" ")
    }

    private fun end(s: String) = if (s.matches("[.?!]$")) s else "$s."

    fun apa(meta: PageMeta): String {
        val people = names(meta.author)
        val `when` = parseDate(meta.published)?.atZone(ZoneOffset.UTC)?.let { "(${it.year}, ${MONTHS[it.monthValue - 1]} ${it.dayOfMonth})" } ?: "(n.d.)"
        val title = end(meta.title.jsTrimmed.ifEmpty { meta.url })
        val site = if (meta.site.isNotEmpty() && meta.site.lowercase() != people.joinToString(", ").lowercase()) " ${end(meta.site)}" else ""
        val who = when {
            people.size == 1 -> apaName(people[0])
            people.size == 2 -> "${apaName(people[0])}, & ${apaName(people[1])}"
            people.size > 2 -> people.dropLast(1).joinToString(", ") { apaName(it) } + ", & " + apaName(people.last())
            else -> ""
        }
        // No author: the title moves to the author's place.
        return if (who.isEmpty()) "$title $`when`.$site ${meta.url}" else "${end(who)} $`when`. $title$site ${meta.url}"
    }

    fun mla(meta: PageMeta, accessed: LocalDate): String {
        val people = names(meta.author)
        val who = when {
            people.size == 1 -> "${end(mlaName(people[0]))} "
            people.size == 2 -> "${mlaName(people[0])}, and ${people[1]}. "
            people.size > 2 -> "${mlaName(people[0])}, et al. "
            else -> ""
        }
        val title = "\"${end(meta.title.jsTrimmed.ifEmpty { meta.url })}\""
        fun day(d: LocalDate) = "${d.dayOfMonth} ${MLA_MONTHS[d.monthValue - 1]} ${d.year}"
        val bare = meta.url.replaceFirst(Regex("^https?://"), "")
        val published = parseDate(meta.published)?.atZone(ZoneOffset.UTC)?.toLocalDate()?.let(::day) ?: ""
        val parts = listOf(meta.site, published, bare).filter { it.isNotEmpty() }.joinToString(", ")
        return "$who$title $parts. Accessed ${day(accessed)}."
    }
}
