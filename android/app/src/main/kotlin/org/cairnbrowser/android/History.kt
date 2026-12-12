package org.cairnbrowser.android

import android.content.Context
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.Job
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import kotlinx.serialization.Serializable
import kotlinx.serialization.builtins.ListSerializer
import org.cairnbrowser.core.SearchEngine
import org.cairnbrowser.core.WebAddress
import org.cairnbrowser.core.encodeURIComponent
import org.cairnbrowser.core.jsTrimmed
import org.json.JSONArray
import java.net.HttpURLConnection
import java.net.URL

/**
 * Pages visited on this phone, kept only on this phone, for the address bar's suggestions.
 * Off when the Setup turns history off; private tabs never add to it. The iPhone's History.
 */
class History(private val context: Context, private val scope: CoroutineScope) {
    @Serializable
    data class Visit(val url: String, val title: String, val at: Long, val count: Int)

    /** Most recent first, one entry per address. */
    var visits by mutableStateOf<List<Visit>>(emptyList())
        private set
    private var saving: Job? = null

    init {
        Files.read(context, FILE)?.let { text ->
            visits = try { Files.json.decodeFromString(ListSerializer(Visit.serializer()), text) } catch (_: Exception) { emptyList() }
        }
    }

    fun record(url: String, title: String) {
        val scheme = WebAddress.parse(url)?.scheme
        if (scheme != "http" && scheme != "https") return
        val now = System.currentTimeMillis()
        val old = visits.firstOrNull { it.url == url }
        val next = if (old != null) old.copy(at = now, count = old.count + 1, title = title.ifEmpty { old.title }) else Visit(url, title, now, 1)
        visits = (listOf(next) + visits.filter { it.url != url }).take(LIMIT)
        save()
    }

    /** A page's title arrives after its address: fill it in without counting a second visit. */
    fun retitle(url: String, title: String) {
        if (title.isEmpty()) return
        val i = visits.indexOfFirst { it.url == url }
        if (i < 0 || visits[i].title == title) return
        visits = visits.toMutableList().also { it[i] = it[i].copy(title = title) }
        save()
    }

    fun clear() {
        visits = emptyList()
        saving?.cancel()
        Files.remove(context, FILE)
    }

    /** Pages whose address or title has every word typed. Sites you go to often come first. */
    fun matches(query: String, limit: Int = 6): List<Visit> {
        val words = query.lowercase().split(Regex("\\s+")).filter { it.isNotEmpty() }
        if (words.isEmpty()) return emptyList()
        val now = System.currentTimeMillis()
        fun score(v: Visit): Double {
            val host = WebAddress.parse(v.url)?.host?.removePrefix("www.") ?: ""
            val days = (now - v.at) / 86_400_000.0
            return v.count / (1 + days / 7) + if (host.startsWith(words[0])) 50 else 0
        }
        return visits.asSequence()
            .filter { v -> "${v.url} ${v.title}".lowercase().let { hay -> words.all { hay.contains(it) } } }
            .take(500).toList()
            .sortedByDescending(::score)
            .take(limit)
    }

    private fun save() {
        saving?.cancel()
        val snapshot = visits
        saving = scope.launch {
            delay(1000)
            val text = withContext(Dispatchers.Default) { Files.json.encodeToString(ListSerializer(Visit.serializer()), snapshot) }
            withContext(Dispatchers.IO) { Files.write(context, FILE, text) }
        }
    }

    companion object {
        const val FILE = "history.json"
        const val LIMIT = 5000
    }
}

/**
 * Search suggestions from the search engine, only when the Setup turns them on (as on the
 * desktop): what's typed goes to the engine as you type. Sent without cookies.
 */
object WebSuggestions {
    suspend fun fetch(query: String, engine: SearchEngine): List<String> = withContext(Dispatchers.IO) {
        val text = query.jsTrimmed
        if (text.length < 2 || Regex("^[a-z]+://", RegexOption.IGNORE_CASE).containsMatchIn(text)) return@withContext emptyList()
        val q = encodeURIComponent(text)
        val address = when (engine) {
            SearchEngine.DUCKDUCKGO -> "https://duckduckgo.com/ac/?q=$q&type=list"
            SearchEngine.GOOGLE -> "https://suggestqueries.google.com/complete/search?client=firefox&q=$q"
            SearchEngine.BRAVE -> "https://search.brave.com/api/suggest?q=$q"
            else -> return@withContext emptyList()
        }
        try {
            val c = URL(address).openConnection() as HttpURLConnection
            c.connectTimeout = 4000
            c.readTimeout = 4000
            c.useCaches = false
            c.setRequestProperty("Cookie", "")
            val body = c.inputStream.bufferedReader().use { it.readText() }
            val list = JSONArray(body).optJSONArray(1) ?: return@withContext emptyList()
            (0 until list.length()).mapNotNull { list.opt(it) as? String }.take(5)
        } catch (_: Exception) {
            emptyList()
        }
    }
}
