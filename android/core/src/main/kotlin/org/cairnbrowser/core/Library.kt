package org.cairnbrowser.core

import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonNull
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import java.security.MessageDigest
import java.time.LocalDateTime

/*
 The library the desktop app syncs (library.json): spaces, pinned tabs, folders, favorites
 and accounts. Read the way the desktop reads it (readLibrary in src/shared/library.ts), and
 the same way the iPhone's CairnKit does, checked against the same fixtures. Read only.
 */

const val LIBRARY_VERSION = 1
const val MAIN_ACCOUNT_ID = "main"
const val MAIN_PARTITION = "persist:cairn"
val SPACE_TINTS = listOf("#d4573b", "#2f6fdf", "#3aa676", "#c28a1e", "#8a5cf6", "#d0457f", "#2a9bb0", "#6b6f78")
val TEXT_SIZES = listOf(0.9, 1.0, 1.1, 1.25, 1.5)

data class LibraryTab(
    val id: String,
    val url: String,
    val title: String,
    /** The name you gave a pinned tab on the computer, shown instead of the page title. */
    val rename: String? = null,
    val favicon: String? = null,
) {
    /** What a row shows: your name for it, else the page title, else the site. */
    val label: String
        get() = when {
            !rename.isNullOrEmpty() -> rename
            title.isNotEmpty() -> title
            else -> WebAddress.parse(url)?.host?.takeIf { it.isNotEmpty() } ?: url
        }
}

data class Folder(val id: String, val name: String, val children: List<String>, val open: Boolean)

sealed interface Item {
    val id: String

    data class Tab(val tab: LibraryTab) : Item {
        override val id get() = tab.id
    }

    data class Dir(val folder: Folder) : Item {
        override val id get() = folder.id
    }
}

/** A weekly time slot. days: 0 = Sunday … 6 = Saturday; times "HH:MM", 24-hour, local. */
data class ScheduleSlot(val days: List<Int>, val start: String, val end: String) {
    companion object {
        fun minutes(hhmm: String): Int {
            val p = hhmm.split(":").mapNotNull { it.toIntOrNull() }
            return if (p.size == 2) p[0] * 60 + p[1] else 0
        }

        internal fun read(raw: JsonElement?): ScheduleSlot? {
            val days = raw["days"].arr?.takeIf { it.isNotEmpty() } ?: return null
            val start = raw["start"].str ?: return null
            val end = raw["end"].str ?: return null
            val nums = days.mapNotNull { it.num }
            if (nums.size != days.size || !nums.all { it == Math.floor(it) && it in 0.0..6.0 }) return null
            val time = "^([01][0-9]|2[0-3]):[0-5][0-9]$"
            if (!start.matches(time) || !end.matches(time) || minutes(start) >= minutes(end)) return null
            return ScheduleSlot(nums.map { it.toInt() }.toSortedSet().toList(), start, end)
        }
    }
}

data class Space(
    val id: String,
    val name: String,
    /** One emoji, or empty for the first letter of the name. */
    val icon: String = "",
    /** "#rrggbb" */
    val tint: String = SPACE_TINTS[0],
    val pinned: List<String> = emptyList(),
    /** The account this space browses as; null means the main one. */
    val account: String? = null,
    /** Page zoom for the space (1 = 100%), when the computer set one. */
    val textSize: Double? = null,
    /** Sites that always open in this space: "docs.google.com", "canvas.school.edu/courses". */
    val routes: List<String> = emptyList(),
    val schedule: List<ScheduleSlot> = emptyList(),
) {
    /** The emoji, or the name's first letter. */
    val badge: String
        get() = icon.ifEmpty { name.firstOrNull()?.toString()?.uppercase() ?: "•" }
}

/** A login: its own cookies and storage. Spaces that share an account share its logins. */
data class Account(val id: String, val name: String, val partition: String, val email: String? = null) {
    /**
     * GeckoView's contextId for this account's cookies on the phone: the same for the same
     * account every time, different for every other one. Keyed on the partition, which never changes.
     */
    val contextId: String
        get() {
            val digest = MessageDigest.getInstance("SHA-256").digest("cairn-data-store:$partition".toByteArray())
            return "cairn-" + digest.take(12).joinToString("") { "%02x".format(it) }
        }
}

/** A page sent from a computer with "Send to phone" (kept a week, twenty at most). [at] is ms since 1970. */
data class SentTab(val url: String, val title: String, val at: Double) {
    val key: String get() = "$url $at"
}

data class Library(
    val spaces: List<Space>,
    val favorites: List<String> = emptyList(),
    val items: Map<String, Item> = emptyMap(),
    /** Main first, always there. */
    val accounts: List<Account> = listOf(mainAccount()),
    /** Sent to the phone from a computer, newest first. */
    val sent: List<SentTab> = emptyList(),
) {
    /** The account a space browses as (the main one when its own is gone). */
    fun accountOf(space: Space?): Account =
        accounts.firstOrNull { it.id == space?.account } ?: accounts.firstOrNull() ?: mainAccount()

    fun tab(id: String): LibraryTab? = (items[id] as? Item.Tab)?.tab
    fun folder(id: String): Folder? = (items[id] as? Item.Dir)?.folder

    /** Every tab inside a list, folders opened up. */
    fun tabs(ids: List<String>, depth: Int = 0): List<LibraryTab> {
        if (depth > 32) return emptyList()
        return ids.flatMap { id ->
            when (val item = items[id]) {
                is Item.Tab -> listOf(item.tab)
                is Item.Dir -> tabs(item.folder.children, depth + 1)
                null -> emptyList()
            }
        }
    }

    /** The space an address belongs to by its routes; the most specific route wins. */
    fun routeFor(url: String): Space? {
        var best: Space? = null
        var length = -1
        for (space in spaces) for (r in space.routes) {
            if (routeMatches(r, url) && r.length > length) {
                best = space
                length = r.length
            }
        }
        return best
    }

    /** The space whose time slot is on at this weekday (0 = Sunday) and minute of the day. */
    fun scheduledSpace(weekday: Int, minute: Int): Space? = spaces.firstOrNull { space ->
        space.schedule.any { weekday in it.days && minute >= ScheduleSlot.minutes(it.start) && minute < ScheduleSlot.minutes(it.end) }
    }

    fun scheduledSpace(at: LocalDateTime): Space? =
        scheduledSpace(at.dayOfWeek.value % 7, at.hour * 60 + at.minute)

    companion object {
        fun mainAccount() = Account(MAIN_ACCOUNT_ID, "Main", MAIN_PARTITION)

        /** What the phone starts with when there's no computer to read from. */
        fun standalone() = Library(spaces = listOf(Space(id = "space_phone", name = "Personal")))

        /** The library in a library.json, or null when it's unusable. */
        fun read(text: String): Library? = read(parseJson(text))

        fun read(raw: JsonElement?): Library? {
            if (raw["version"].num != LIBRARY_VERSION.toDouble()) return null
            val rawSpaces = raw["spaces"].arr?.takeIf { it.isNotEmpty() } ?: return null
            val rawItems = raw["items"].obj ?: return null

            val items = LinkedHashMap<String, Item>()
            for ((id, item) in rawItems) {
                when (item["kind"].str) {
                    "tab" -> {
                        val url = item["url"].str ?: continue
                        items[id] = Item.Tab(LibraryTab(id, url, item["title"].str ?: "", item["rename"].str, item["favicon"].str))
                    }
                    "folder" -> {
                        val children = item["children"].arr ?: continue
                        items[id] = Item.Dir(Folder(id, item["name"].str ?: "Folder", children.mapNotNull { it.str }, item["open"].bool ?: false))
                    }
                }
            }
            fun known(ids: JsonElement?) = (ids.arr ?: JsonArray(emptyList())).mapNotNull { it.str }.filter { it in items }

            val spaces = mutableListOf<Space>()
            val isolated = mutableSetOf<String>()
            for (s in rawSpaces) {
                val id = s["id"].str ?: continue
                if (s["private"].bool == true) continue
                val tint = s["tint"].str?.takeIf { it.matches("^#[0-9a-f]{6}$", ignoreCase = true) } ?: SPACE_TINTS[0]
                val size = s["textSize"].num?.takeIf { it in TEXT_SIZES && it != 1.0 }
                spaces += Space(
                    id = id,
                    name = jsString(s["name"]) ?: "Space",
                    icon = jsString(s["icon"]) ?: "",
                    tint = tint,
                    pinned = known(s["pinned"]),
                    account = s["account"].str,
                    textSize = size,
                    routes = (s["routes"].arr ?: emptyList()).mapNotNull { it.str?.let(::cleanRoute) }.take(100),
                    schedule = (s["schedule"].arr ?: emptyList()).mapNotNull { ScheduleSlot.read(it) }.take(50),
                )
                if (s["isolated"].bool == true) isolated += id
            }
            if (spaces.isEmpty()) return null

            val accounts = readAccounts(raw["accounts"]).toMutableList()
            for (i in spaces.indices) {
                var space = spaces[i]
                // A "Separate logins" space from before accounts becomes an account of its own.
                if (space.id in isolated && space.account == null) {
                    val account = Account("acct_${space.id}", space.name, "persist:cairn-space-${space.id}")
                    accounts += account
                    space = space.copy(account = account.id)
                }
                val a = space.account
                if (a != null && (a == MAIN_ACCOUNT_ID || accounts.none { it.id == a })) space = space.copy(account = null)
                spaces[i] = space
            }
            for ((id, item) in items.toList()) {
                if (item is Item.Dir) items[id] = Item.Dir(item.folder.copy(children = item.folder.children.filter { it in items }))
            }
            return Library(spaces, known(raw["favorites"]), items, accounts, readSent(raw["sent"]))
        }

        /** readSent on the desktop: web pages only, a week at most, the twenty newest. */
        fun readSent(raw: JsonElement?, now: Double = System.currentTimeMillis().toDouble()): List<SentTab> {
            val cutoff = now - 7 * 86_400_000.0
            val seen = HashSet<String>()
            val out = mutableListOf<SentTab>()
            for (t in raw.arr ?: return emptyList()) {
                val url = t["url"].str ?: continue
                val at = t["at"].num ?: continue
                if (!Regex("^https?://", RegexOption.IGNORE_CASE).containsMatchIn(url) || at < cutoff) continue
                val tab = SentTab(url.jsPrefix(4000), (t["title"].str ?: "").jsPrefix(300), at)
                if (seen.add(tab.key)) out += tab
            }
            return out.sortedByDescending { it.at }.take(20)
        }

        private fun readAccounts(raw: JsonElement?): List<Account> {
            var main = mainAccount()
            val out = mutableListOf<Account>()
            for (a in raw.arr ?: emptyList()) {
                val id = a["id"].str ?: continue
                val name = a["name"].str ?: continue
                if (id == MAIN_ACCOUNT_ID) {
                    val cut = name.jsPrefix(40)
                    if (cut.isNotEmpty()) main = main.copy(name = cut)
                    a["email"].str?.let { main = main.copy(email = it) }
                    continue
                }
                // Partitions are Cairn's own names; anything else in the file is ignored.
                val partition = a["partition"].str ?: continue
                if (!partition.matches("^persist:cairn-(space|account)-[A-Za-z0-9_-]+$") || out.any { it.id == id }) continue
                out += Account(id, name.jsPrefix(40), partition, a["email"].str)
            }
            return listOf(main) + out
        }

        /** JavaScript's `String(x ?? fallback)` for the values a hand-edited file can hold. */
        private fun jsString(v: JsonElement?): String? = when {
            v == null || v is JsonNull -> null
            v is JsonPrimitive && v.isString -> v.content
            v is JsonPrimitive && v.bool != null -> v.content
            v is JsonPrimitive -> v.num?.let { n -> if (n == Math.floor(n) && Math.abs(n) < 1e15) n.toLong().toString() else n.toString() }
            v is JsonObject || v is JsonArray -> null
            else -> null
        }
    }
}

/** A route as typed ("https://Docs.Google.com/") made tidy, or null if it isn't one. */
fun cleanRoute(text: String): String? {
    var r = text.jsTrimmed.lowercase().replace(Regex("^https?://"), "")
    if (r.startsWith("www.")) r = r.substring(4)
    r = r.trimEnd('/')
    return if (r.matches("^[a-z0-9-]+(\\.[a-z0-9-]+)+(/[^\\s]*)?$", ignoreCase = true)) r else null
}

/** Does a route ("host" or "host/path") cover this address? Subdomains count; paths match by prefix. */
fun routeMatches(route: String, url: String): Boolean {
    val u = WebAddress.parse(url) ?: return false
    if (u.scheme != "http" && u.scheme != "https" || u.host.isEmpty()) return false
    val slash = route.indexOf('/')
    val host = if (slash < 0) route else route.substring(0, slash)
    val path = if (slash < 0) "" else route.substring(slash)
    val h = u.host.removePrefix("www.")
    if (h != host && !h.endsWith(".$host")) return false
    if (path.isEmpty()) return true
    val p = u.path.lowercase().ifEmpty { "/" }
    return p == path || p.startsWith(if (path.endsWith("/")) path else "$path/")
}
