package org.cairnbrowser.core

import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonNull

/*
 The part of a Setup (setup.json) the phone uses: theme, search, site rules, blocking,
 history and archiving. Read like the desktop's readSetup in src/shared/setup.ts: a bad field
 takes the base preset's value, the rest of the file still counts.
 */

const val SETUP_VERSION = 1

private inline fun <reified E : Enum<E>> enumOf(id: String?): E? =
    enumValues<E>().firstOrNull { it.name.lowercase() == id }

enum class ThemeMode { SYSTEM, LIGHT, DARK; val id get() = name.lowercase() }
enum class Radius { SQUARE, SOFT, ROUND; val id get() = name.lowercase() }
enum class Density { COMFORTABLE, COMPACT, LARGE; val id get() = name.lowercase() }
enum class ThemeFont { SYSTEM, ROUNDED, MONO; val id get() = name.lowercase() }
enum class Contrast { NORMAL, HIGH; val id get() = name.lowercase() }

/** A per-site tweak from the computer: CSS, zoom, or letting ads through. */
data class SiteRule(
    /** "youtube.com" matches it and its subdomains; "*.example.com" only subdomains. */
    val match: String,
    val css: String? = null,
    /** 0.5 to 3, rounded to hundredths. */
    val zoom: Double? = null,
    /** false lets this site show ads. */
    val ads: Boolean? = null,
) {
    /** Does this rule apply to a page on this host? (The desktop's ruleMatches.) */
    fun matches(host: String): Boolean {
        val h = host.lowercase()
        return if (match.startsWith("*.")) h.endsWith(match.substring(1)) else h == match || h.endsWith(".$match")
    }

    companion object {
        /** Anything in CSS that makes a request. Any backslash counts (escapes can spell url( in pieces). */
        internal const val LOADS_SOMETHING = """url\s*\(|@import|image-set\s*\(|-webkit-image-set\s*\(|src\s*\(|\\"""

        internal fun read(raw: JsonElement?): SiteRule? {
            raw.obj ?: return null
            val m = raw["match"].str?.jsTrimmed?.lowercase() ?: return null
            if (!m.matches("""^(\*\.)?[a-z0-9-]+(\.[a-z0-9-]+)*$""", ignoreCase = true)) return null
            var css = raw["css"].str?.takeIf { it.jsTrimmed.isNotEmpty() }?.jsPrefix(20_000)
            val zoom = raw["zoom"].num?.takeIf { it in 0.5..3.0 }?.let { Math.round(it * 100) / 100.0 }
            val ads = if (raw["ads"].bool == false) false else null
            if (css != null && css.matches(LOADS_SOMETHING, ignoreCase = true)) css = null
            return if (css != null || zoom != null || ads == false) SiteRule(m, css, zoom, ads) else null
        }
    }
}

enum class SearchEngine(internal val template: String) {
    DUCKDUCKGO("https://duckduckgo.com/?q=%s"),
    STARTPAGE("https://www.startpage.com/do/search?q=%s"),
    BRAVE("https://search.brave.com/search?q=%s"),
    GOOGLE("https://www.google.com/search?q=%s"),
    KAGI("https://kagi.com/search?q=%s"),
    ECOSIA("https://www.ecosia.org/search?q=%s"),
    CUSTOM("https://duckduckgo.com/?q=%s");

    val id get() = name.lowercase()

    companion object {
        fun of(id: String?): SearchEngine? = enumOf<SearchEngine>(id)
    }
}

data class Search(val engine: SearchEngine, /** Only for CUSTOM: an https:// address containing %s. */ val customURL: String? = null) {
    fun url(query: String): String {
        val template = if (engine == SearchEngine.CUSTOM) customURL ?: engine.template else engine.template
        val i = template.indexOf("%s")
        return if (i < 0) template else template.substring(0, i) + encodeURIComponent(query) + template.substring(i + 2)
    }
}

data class Setup(
    val name: String,
    val basedOn: String,
    val themeMode: ThemeMode,
    /** "#rrggbb", lower case. */
    val accent: String,
    val search: Search,
    val blockAds: Boolean,
    val radius: Radius = Radius.SOFT,
    val density: Density = Density.COMFORTABLE,
    val font: ThemeFont = ThemeFont.SYSTEM,
    val contrast: Contrast = Contrast.NORMAL,
    val sites: List<SiteRule> = emptyList(),
    /** Hours before an untouched tab is archived; 0 never. */
    val archiveAfterHours: Int = 12,
    val history: Boolean = true,
    val searchSuggestions: Boolean = false,
) {
    /** Host patterns from site rules with "ads": false: sites the blocker lets through. */
    val allowAds: List<String> get() = sites.filter { it.ads == false }.map { it.match }

    /** Whether ads are let through on this host (the desktop's ruleMatches). */
    fun allowsAds(host: String) = sites.any { it.ads == false && it.matches(host) }

    /** The rules for a page on this host, in file order. */
    fun rules(host: String) = sites.filter { it.matches(host) }

    /** The zoom a page opens at: the first matching rule with a zoom, else the space's text size. */
    fun zoom(host: String, space: Space?): Double =
        rules(host).firstOrNull { it.zoom != null }?.zoom ?: space?.textSize ?: 1.0

    companion object {
        val PRESET_IDS = listOf("classic", "minimal", "student", "developer", "keyboard")

        fun preset(id: String): Setup {
            val ddg = Search(SearchEngine.DUCKDUCKGO)
            return when (id) {
                "minimal" -> Setup("Minimal", id, ThemeMode.SYSTEM, "#3c3a36", ddg, true, radius = Radius.SQUARE, density = Density.COMPACT, archiveAfterHours = 24)
                "student" -> Setup("Student", id, ThemeMode.SYSTEM, "#2f6fdf", ddg, true, radius = Radius.ROUND, font = ThemeFont.ROUNDED, archiveAfterHours = 168)
                "developer" -> Setup("Developer", id, ThemeMode.DARK, "#3aa676", ddg, true, radius = Radius.SQUARE, density = Density.COMPACT, font = ThemeFont.MONO, archiveAfterHours = 24)
                "keyboard" -> Setup("Keyboard-only", id, ThemeMode.SYSTEM, "#8a5cf6", ddg, true, density = Density.COMPACT)
                else -> Setup("Classic", "classic", ThemeMode.SYSTEM, "#d4573b", ddg, true)
            }
        }

        val CLASSIC = preset("classic")

        /** Never fails: anything that isn't a Setup reads as the Classic preset. */
        fun read(text: String): Setup = read(parseJson(text) ?: JsonNull)

        fun read(raw: JsonElement?): Setup {
            raw.obj ?: return CLASSIC
            // Setup files from Cairn 0.1 previews called Classic "arc-like".
            val rawBase = raw["basedOn"].str.let { if (it == "arc-like") "classic" else it }
            val basedOn = rawBase?.takeIf { it in PRESET_IDS } ?: "classic"
            val base = preset(basedOn)
            var out = base
            raw["name"].str?.jsTrimmed?.takeIf { it.isNotEmpty() && it != "Arc-like" }?.let { out = out.copy(name = it.jsPrefix(60)) }
            enumOf<ThemeMode>(raw.path("theme.mode").str)?.let { out = out.copy(themeMode = it) }
            raw.path("theme.accent").str?.takeIf { it.matches("^#[0-9a-f]{6}$", ignoreCase = true) }?.let { out = out.copy(accent = it.lowercase()) }
            SearchEngine.of(raw.path("search.engine").str)?.let { out = out.copy(search = Search(it)) }
            if (out.search.engine == SearchEngine.CUSTOM) {
                val custom = raw.path("search.customUrl").str
                out = if (custom != null && custom.matches("""^https://[^\s]+%s""")) out.copy(search = out.search.copy(customURL = custom))
                else out.copy(search = base.search)
            }
            raw.path("behavior.blockAds").bool?.let { out = out.copy(blockAds = it) }
            enumOf<Radius>(raw.path("theme.radius").str)?.let { out = out.copy(radius = it) }
            enumOf<Density>(raw.path("theme.density").str)?.let { out = out.copy(density = it) }
            enumOf<ThemeFont>(raw.path("theme.font").str)?.let { out = out.copy(font = it) }
            enumOf<Contrast>(raw.path("theme.contrast").str)?.let { out = out.copy(contrast = it) }
            raw.path("behavior.archiveAfterHours").num?.takeIf { it in listOf(0.0, 6.0, 12.0, 24.0, 168.0) }?.let { out = out.copy(archiveAfterHours = it.toInt()) }
            raw.path("behavior.history").bool?.let { out = out.copy(history = it) }
            raw.path("behavior.searchSuggestions").bool?.let { out = out.copy(searchSuggestions = it) }
            // A rule needs a valid host and something to do; one whose CSS was refused still counts for its other parts.
            raw["sites"].arr?.let { sites -> out = out.copy(sites = sites.take(200).mapNotNull { SiteRule.read(it) }) }
            return out
        }
    }
}

/**
 * Turns what someone typed into an address: a full URL, a bare domain ("github.com/x",
 * "localhost:3000"), or otherwise a search. The desktop's resolveInput, to the character.
 */
fun resolveInput(input: String, search: Search): String {
    val text = input.jsTrimmed
    if (text.isEmpty()) return ""
    if (text.matches("^(https?|file)://", ignoreCase = true)) return text
    if (text.matches("^about:blank$", ignoreCase = true)) return text
    if (!text.matches("""\s""")) {
        if (text.matches("""^([a-z0-9-]+\.)*(localhost|[a-z0-9-]+\.(local|lan|internal|test|home\.arpa))(:[0-9]+)?(/.*)?$""", ignoreCase = true) || text.matches("""^[0-9]{1,3}(\.[0-9]{1,3}){3}(:[0-9]+)?(/.*)?$""")) return "http://$text"
        if (text.matches("""^[a-z0-9-]+(\.[a-z0-9-]+)*\.[a-z]{2,}(:[0-9]+)?(/.*)?$""", ignoreCase = true)) return "https://$text"
    }
    return search.url(text)
}

/** JavaScript's encodeURIComponent: everything but A–Z a–z 0–9 - _ . ! ~ * ' ( ) is escaped as UTF-8. */
fun encodeURIComponent(s: String): String {
    val keep = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_.!~*'()"
    val out = StringBuilder()
    for (b in s.toByteArray(Charsets.UTF_8)) {
        val c = (b.toInt() and 0xff)
        if (c < 0x80 && keep.indexOf(c.toChar()) >= 0) out.append(c.toChar()) else out.append('%').append("%02X".format(c))
    }
    return out.toString()
}
