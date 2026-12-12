package org.cairnbrowser.android

import android.app.Application
import android.content.ActivityNotFoundException
import android.content.Intent
import android.net.Uri
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateMapOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import androidx.core.content.edit
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.Job
import kotlinx.coroutines.MainScope
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import kotlinx.serialization.builtins.ListSerializer
import kotlinx.serialization.builtins.MapSerializer
import kotlinx.serialization.builtins.serializer
import org.cairnbrowser.core.Account
import org.cairnbrowser.core.Library
import org.cairnbrowser.core.LibraryTab
import org.cairnbrowser.core.Setup
import org.cairnbrowser.core.Space
import org.cairnbrowser.core.ThemeMode
import org.cairnbrowser.core.isNavigable
import org.cairnbrowser.core.opensInAnotherApp
import org.cairnbrowser.core.resolveInput
import org.mozilla.geckoview.GeckoRuntimeSettings
import org.mozilla.geckoview.WebResponse
import java.time.LocalDateTime
import java.util.UUID

/**
 * Everything the phone app knows: the computer's Setup and library (read from Google Drive or
 * a folder), this phone's own tabs, private tabs, the archive and history, and the open pages.
 * The iPhone's AppStore, for Android.
 */
class Cairn(val app: Application) {
    val scope: CoroutineScope = MainScope()
    private val prefs = app.getSharedPreferences("cairn", Application.MODE_PRIVATE)

    val engine = Engine(app)
    val prompts = Prompts(this)
    val permissions = Permissions(this)
    val history = History(app, scope)

    var setup by mutableStateOf(Setup.CLASSIC)
        private set
    var library by mutableStateOf(Library.standalone())
        private set
    var source by mutableStateOf(Source.entries.firstOrNull { it.name == prefs.getString("source", null) } ?: Source.UNSET)
        private set
    var refreshing by mutableStateOf(false)
        private set
    var problem by mutableStateOf<String?>(null)
        private set
    var lastRead by mutableStateOf(prefs.getLong("lastRead", 0L).takeIf { it > 0 })
        private set

    var spaceId by mutableStateOf(prefs.getString("space", "") ?: "")
        private set
    var open by mutableStateOf<OpenTab?>(null)
        private set
    val phoneTabs = mutableStateMapOf<String, List<PhoneTab>>()
    val privateTabs = mutableStateMapOf<String, List<PhoneTab>>()
    var archive by mutableStateOf<List<ArchivedTab>>(emptyList())
        private set
    var phoneAllowsAds by mutableStateOf(prefs.getStringSet("allowAds", emptySet())!!.toSet())
        private set

    /** Brief notes at the bottom of the screen ("Opened in School"). */
    var toast by mutableStateOf<String?>(null)
        private set
    var fullscreen by mutableStateOf(false)
    var pageContext by mutableStateOf<PageContext?>(null)
    var focusAddress by mutableStateOf(false)

    /** The activity on screen, for dialogs, the file picker and other apps. */
    var activity: MainActivity? = null

    private val sessions = LinkedHashMap<String, TabSession>()
    private var toastJob: Job? = null
    private var lastSlot: String? = "unset"

    init {
        Files.read(app, "phone-tabs.json")?.let { text ->
            try {
                phoneTabs.putAll(Files.json.decodeFromString(MapSerializer(String.serializer(), ListSerializer(PhoneTab.serializer())), text))
            } catch (_: Exception) {}
        }
        Files.read(app, "phone-archive.json")?.let { text ->
            archive = try { Files.json.decodeFromString(ListSerializer(ArchivedTab.serializer()), text) } catch (_: Exception) { emptyList() }
        }
        if (source == Source.DRIVE || source == Source.FOLDER) {
            Files.read(app, SETUP_FILE)?.let { setup = Setup.read(it) }
            Files.read(app, LIBRARY_FILE)?.let { text -> Library.read(text)?.let { library = it } }
        }
        setupChanged()
    }

    /* ---------- Spaces and tabs ---------- */

    val currentSpace: Space get() = library.spaces.firstOrNull { it.id == spaceId } ?: library.spaces[0]

    fun space(id: String?): Space? = library.spaces.firstOrNull { it.id == id }

    fun selectSpace(id: String) {
        spaceId = id
        prefs.edit { putString("space", id) }
    }

    fun tabs(spaceId: String): List<PhoneTab> = phoneTabs[spaceId] ?: emptyList()
    fun privateTabs(spaceId: String): List<PhoneTab> = privateTabs[spaceId] ?: emptyList()

    /** The page on screen, opened if it wasn't. */
    val current: TabSession? get() = open?.let(::sessionFor)

    fun openLibraryTab(tab: LibraryTab) {
        open = OpenTab(tab.id, currentSpace.id, OpenTab.Kind.LIBRARY, tab.url)
    }

    fun openPhoneTab(tab: PhoneTab, isPrivate: Boolean = false) {
        val sid = currentSpace.id
        if (!isPrivate) {
            phoneTabs[sid]?.let { list -> phoneTabs[sid] = list.map { if (it.id == tab.id) it.copy(lastActive = System.currentTimeMillis()) else it } }
            savePhoneTabs()
        }
        open = OpenTab(tab.id, sid, if (isPrivate) OpenTab.Kind.PRIVATE else OpenTab.Kind.PHONE, tab.url)
    }

    fun closeOpen() {
        open = null
        fullscreen = false
    }

    /** Opens what was typed in the address bar: in the space its site belongs to (routes), otherwise this one. */
    fun go(text: String, isPrivate: Boolean = false) {
        val url = resolveInput(text, setup.search)
        val here = current
        // Typed into an open tab's bar: that tab goes there, as in every browser.
        if (here != null && open?.kind != OpenTab.Kind.LIBRARY && (isPrivate == here.isPrivate) && library.routeFor(url)?.id.let { it == null || it == here.spaceId }) {
            if (isNavigable(url)) here.load(url)
            return
        }
        addTab(url, currentSpace.id, routed = true, isPrivate = isPrivate)
    }

    /** A new tab on this phone, opened straight away; routed: a space whose routes claim the address gets it. */
    fun addTab(url: String, inSpace: String? = null, routed: Boolean = false, isPrivate: Boolean = false): PhoneTab? {
        if (!isNavigable(url)) return null
        val claimed = if (routed && !isPrivate) library.routeFor(url)?.id else null
        val target = claimed ?: space(inSpace)?.id ?: currentSpace.id
        val tab = PhoneTab("${if (isPrivate) "private" else "phone"}_${UUID.randomUUID().toString().take(8)}", url)
        if (isPrivate) privateTabs[target] = listOf(tab) + privateTabs(target)
        else {
            phoneTabs[target] = listOf(tab) + tabs(target)
            savePhoneTabs()
        }
        if (claimed != null && target != currentSpace.id) space(target)?.let { show(app.getString(R.string.opened_in, it.name)) }
        selectSpace(target)
        openPhoneTab(tab, isPrivate)
        return tab
    }

    /** A link to a site another space claims, unless this page is itself on that space's sites (a sign-in moving between them). */
    fun route(url: String, from: TabSession): Boolean {
        if (from.isPrivate) return false
        val target = library.routeFor(url) ?: return false
        if (from.spaceId == null || target.id == from.spaceId) return false
        if (library.routeFor(from.url)?.id == target.id) return false
        addTab(url, target.id)
        show(app.getString(R.string.opened_in, target.name))
        return true
    }

    /** A page opened a window (target=_blank, window.open): a new tab beside it, in the same space and mode. */
    fun newWindow(from: TabSession, url: String): TabSession? {
        val sid = from.spaceId ?: currentSpace.id
        val tab = PhoneTab("${if (from.isPrivate) "private" else "phone"}_${UUID.randomUUID().toString().take(8)}", url)
        if (from.isPrivate) privateTabs[sid] = listOf(tab) + privateTabs(sid)
        else {
            phoneTabs[sid] = listOf(tab) + tabs(sid)
            savePhoneTabs()
        }
        val account = library.accountOf(space(sid))
        val key = TabSession.key(tab.id, account.id, from.isPrivate)
        val session = TabSession(this, key, tab.id, sid, from.isPrivate, account.contextId)
        remember(session)
        open = OpenTab(tab.id, sid, if (from.isPrivate) OpenTab.Kind.PRIVATE else OpenTab.Kind.PHONE, url)
        return session
    }

    fun close(tab: PhoneTab, spaceId: String) {
        if (tab.id.startsWith("private_")) {
            privateTabs[spaceId] = privateTabs(spaceId).filter { it.id != tab.id }
            drop("private|${tab.id}")
            if (open?.tabId == tab.id) closeOpen()
            return
        }
        phoneTabs[spaceId] = tabs(spaceId).filter { it.id != tab.id }
        for (a in library.accounts) drop("${a.id}|${tab.id}")
        if (open?.tabId == tab.id) closeOpen()
        savePhoneTabs()
    }

    fun closeAll(spaceId: String) = tabs(spaceId).forEach { close(it, spaceId) }

    fun closeAllPrivate() {
        if (open?.kind == OpenTab.Kind.PRIVATE) closeOpen()
        for (key in sessions.keys.filter { it.startsWith("private|") }) drop(key)
        privateTabs.clear()
    }

    /** A page asked to close itself (window.close()). */
    fun closeSession(s: TabSession) {
        val sid = s.spaceId ?: return
        (if (s.isPrivate) privateTabs(sid) else tabs(sid)).firstOrNull { it.id == s.tabId }?.let { close(it, sid) }
    }

    /* ---------- Pages ---------- */

    private fun sessionFor(o: OpenTab): TabSession {
        val isPrivate = o.kind == OpenTab.Kind.PRIVATE
        val account: Account = library.accountOf(space(o.spaceId))
        val key = TabSession.key(o.tabId, account.id, isPrivate)
        sessions[key]?.let {
            it.lastUsed = System.currentTimeMillis()
            it.ensureOpen()
            return it
        }
        val s = TabSession(this, key, o.tabId, o.spaceId, isPrivate, account.contextId)
        remember(s)
        s.load(o.url)
        return s
    }

    /** Keeps the eight most recent pages alive; older ones close and reload when you come back to them. */
    private fun remember(s: TabSession) {
        sessions[s.key] = s
        while (sessions.size > 8) {
            val oldest = sessions.values.filter { it.key != s.key }.minByOrNull { it.lastUsed } ?: break
            drop(oldest.key)
        }
    }

    private fun drop(key: String) {
        sessions.remove(key)?.close()
    }

    fun pageChanged(s: TabSession) {
        update(s, s.url, null)
        s.sendStyle()
    }

    fun retitled(s: TabSession) {
        update(s, null, s.title)
        if (!s.isPrivate && setup.history) history.retitle(s.url, s.title)
    }

    fun visited(s: TabSession) {
        if (!s.isPrivate && setup.history) history.record(s.url, s.title)
    }

    /** A phone tab's page changed: remember where it is, so it reopens there. */
    private fun update(s: TabSession, url: String?, title: String?) {
        val sid = s.spaceId ?: return
        val list = (if (s.isPrivate) privateTabs(sid) else tabs(sid))
        val i = list.indexOfFirst { it.id == s.tabId }
        if (i < 0) return
        var tab = list[i]
        if (url != null && isNavigable(url)) tab = tab.copy(url = url)
        if (!title.isNullOrEmpty()) tab = tab.copy(title = title)
        if (tab == list[i]) return
        val next = list.toMutableList().also { it[i] = tab }
        if (s.isPrivate) privateTabs[sid] = next
        else {
            phoneTabs[sid] = next
            savePhoneTabs()
        }
    }

    fun zoomFor(host: String, spaceId: String?): Double = setup.zoom(host, space(spaceId))

    fun siteCss(host: String): String = if (host.isEmpty()) "" else setup.rules(host).mapNotNull { it.css }.joinToString("\n")

    /** mailto:, tel:, geo:, market: and intent: links, handed to the app that opens them. */
    fun openOutside(uri: String, from: TabSession) {
        val a = activity ?: return
        try {
            val intent = if (uri.startsWith("intent:")) {
                val parsed = Intent.parseUri(uri, Intent.URI_INTENT_SCHEME)
                // Only an app's own link: never a component the page names, never extras.
                Intent(parsed.action ?: Intent.ACTION_VIEW, parsed.data).apply { `package` = parsed.`package` }.also {
                    if (it.resolveActivity(a.packageManager) == null) {
                        parsed.getStringExtra("browser_fallback_url")?.takeIf { url -> isNavigable(url) }?.let { url -> from.load(url) }
                        return
                    }
                }
            } else if (opensInAnotherApp(uri)) Intent(Intent.ACTION_VIEW, Uri.parse(uri)) else return
            intent.addCategory(Intent.CATEGORY_BROWSABLE)
            intent.selector = null
            a.startActivity(intent)
        } catch (_: ActivityNotFoundException) {
            show(app.getString(R.string.no_app_for_link))
        } catch (_: Exception) {
        }
    }

    fun download(response: WebResponse, isPrivate: Boolean) {
        scope.launch {
            val name = Downloads.save(app, response)
            show(if (name != null) app.getString(R.string.downloaded, name) else app.getString(R.string.download_failed))
        }
    }

    /* ---------- Sync ---------- */

    /** Reads the computer's files again, from wherever the phone reads them. */
    suspend fun refresh() {
        if (refreshing) return
        when (source) {
            Source.DRIVE -> {
                refreshing = true
                try {
                    val auth = Drive.authorize(app)
                    val token = auth.accessToken
                    if (auth.hasResolution() || token == null) problem = app.getString(R.string.drive_sign_in_again)
                    else take(Drive.read(token))
                } catch (e: SyncProblem) {
                    problem = e.message
                } catch (_: Exception) {
                    problem = app.getString(R.string.drive_unavailable)
                } finally {
                    refreshing = false
                }
            }
            Source.FOLDER -> {
                val tree = prefs.getString("folder", null)?.let(Uri::parse) ?: return
                refreshing = true
                try {
                    take(withContext(Dispatchers.IO) { SyncFolder.read(app, tree) })
                } catch (e: SyncProblem) {
                    problem = e.message
                } catch (_: Exception) {
                    problem = app.getString(R.string.folder_unavailable)
                } finally {
                    refreshing = false
                }
            }
            else -> Unit
        }
    }

    private fun take(c: SyncContents) {
        problem = null
        c.setup?.let {
            Files.write(app, SETUP_FILE, it)
            setup = Setup.read(it)
        }
        c.library?.let { text ->
            val lib = Library.read(text)
            if (lib == null) problem = app.getString(R.string.library_unreadable)
            else {
                Files.write(app, LIBRARY_FILE, text)
                library = lib
            }
        }
        lastRead = System.currentTimeMillis()
        prefs.edit { putLong("lastRead", lastRead!!) }
        if (open != null && space(open!!.spaceId) == null) closeOpen()
        setupChanged()
    }

    /** Google Drive was granted: read from it from now on. */
    suspend fun useDrive() {
        changeSource(Source.DRIVE)
        refresh()
    }

    suspend fun useFolder(tree: Uri) {
        try {
            app.contentResolver.takePersistableUriPermission(tree, Intent.FLAG_GRANT_READ_URI_PERMISSION)
        } catch (_: Exception) {}
        prefs.edit { putString("folder", tree.toString()) }
        changeSource(Source.FOLDER)
        refresh()
    }

    fun startWithoutComputer() = changeSource(Source.PHONE)

    /** Stops reading from the computer: the phone keeps its own tabs, and goes back to the Classic Setup. */
    fun disconnect() {
        prefs.getString("folder", null)?.let { uri ->
            try {
                app.contentResolver.releasePersistableUriPermission(Uri.parse(uri), Intent.FLAG_GRANT_READ_URI_PERMISSION)
            } catch (_: Exception) {}
        }
        prefs.edit { remove("folder"); remove("lastRead") }
        Files.remove(app, SETUP_FILE)
        Files.remove(app, LIBRARY_FILE)
        setup = Setup.CLASSIC
        library = Library.standalone()
        lastRead = null
        problem = null
        closeOpen()
        changeSource(Source.PHONE)
        setupChanged()
    }

    private fun changeSource(s: Source) {
        source = s
        prefs.edit { putString("source", s.name) }
    }

    /* ---------- Archive, timetable, blocking ---------- */

    /** Phone tabs left alone longer than the Setup says go to the archive (0: never). */
    fun archiveStale(now: Long = System.currentTimeMillis()) {
        val hours = setup.archiveAfterHours
        if (hours <= 0) return
        val cutoff = now - hours * 3_600_000L
        var moved = false
        val added = mutableListOf<ArchivedTab>()
        for ((sid, list) in phoneTabs.toMap()) {
            val name = space(sid)?.name ?: ""
            val stale = list.filter { it.lastActive < cutoff && open?.tabId != it.id }
            if (stale.isEmpty()) continue
            stale.forEach { t ->
                added += ArchivedTab(t.id, t.url, t.title, name, now)
                for (a in library.accounts) drop("${a.id}|${t.id}")
            }
            phoneTabs[sid] = list - stale.toSet()
            moved = true
        }
        if (!moved) return
        archive = (added + archive).take(200)
        savePhoneTabs()
        saveArchive()
    }

    fun reopen(item: ArchivedTab) {
        archive = archive.filter { it.id != item.id }
        saveArchive()
        addTab(item.url)
    }

    fun clearArchive() {
        archive = emptyList()
        saveArchive()
    }

    /** A space whose class (or work) time has just started comes forward, once per slot. */
    fun checkSchedule(now: LocalDateTime = LocalDateTime.now()) {
        if (BuildConfig.TEST_HOOKS && prefs.getBoolean("noSchedule", false)) return
        val s = library.scheduledSpace(now)
        if (lastSlot == s?.id) return
        lastSlot = s?.id
        if (s == null || s.id == spaceId || source == Source.PHONE || source == Source.UNSET) return
        selectSpace(s.id)
        if (open != null && open?.spaceId != s.id) closeOpen()
        show(app.getString(R.string.switched_for_timetable, s.name))
    }

    fun allowsAds(host: String): Boolean = setup.allowsAds(host) || siteKey(host) in phoneAllowsAds

    /** Turns blocking off or back on for one site, on this phone, and reloads the page. */
    fun setBlocking(on: Boolean, s: TabSession) {
        val host = s.host.ifEmpty { return }
        phoneAllowsAds = if (on) phoneAllowsAds - siteKey(host) else phoneAllowsAds + siteKey(host)
        prefs.edit { putStringSet("allowAds", phoneAllowsAds) }
        pushBlocking()
        s.session.reload()
    }

    fun blockEverywhereAgain() {
        phoneAllowsAds = emptySet()
        prefs.edit { remove("allowAds") }
        pushBlocking()
    }

    private fun pushBlocking() = engine.setBlocking(setup.blockAds, setup.allowAds + phoneAllowsAds)

    fun historyMatches(text: String): List<History.Visit> = if (setup.history) history.matches(text, 5) else emptyList()

    suspend fun webSuggestions(text: String): List<String> = if (setup.searchSuggestions) WebSuggestions.fetch(text, setup.search.engine) else emptyList()

    fun show(text: String) {
        toast = text
        toastJob?.cancel()
        toastJob = scope.launch {
            delay(3000)
            toast = null
        }
    }

    /** The app came to the front: read the computer's files, archive old tabs, check the timetable. */
    fun foreground() {
        scope.launch {
            refresh()
            archiveStale()
            checkSchedule()
        }
    }

    private fun setupChanged() {
        pushBlocking()
        engine.setDark(
            when (setup.themeMode) {
                ThemeMode.LIGHT -> GeckoRuntimeSettings.COLOR_SCHEME_LIGHT
                ThemeMode.DARK -> GeckoRuntimeSettings.COLOR_SCHEME_DARK
                ThemeMode.SYSTEM -> GeckoRuntimeSettings.COLOR_SCHEME_SYSTEM
            },
        )
        if (library.spaces.none { it.id == spaceId }) selectSpace(library.spaces[0].id)
        sessions.values.forEach { it.sendStyle() }
    }

    private fun saveArchive() {
        val text = Files.json.encodeToString(ListSerializer(ArchivedTab.serializer()), archive)
        scope.launch(Dispatchers.IO) { Files.write(app, "phone-archive.json", text) }
    }

    private fun savePhoneTabs() {
        // Only spaces that still exist; a space deleted on the computer takes its phone tabs with it.
        val known = library.spaces.map { it.id }.toSet()
        val kept = phoneTabs.filter { it.key in known && it.value.isNotEmpty() }
        val text = Files.json.encodeToString(MapSerializer(String.serializer(), ListSerializer(PhoneTab.serializer())), kept)
        scope.launch(Dispatchers.IO) { Files.write(app, "phone-tabs.json", text) }
    }

    /** For UI tests: starts empty, with no timetable moving things around. */
    fun resetForTests() {
        prefs.edit { clear(); putBoolean("noSchedule", true) }
        for (key in sessions.keys.toList()) drop(key)
        listOf("phone-tabs.json", "phone-archive.json", SETUP_FILE, LIBRARY_FILE).forEach { Files.remove(app, it) }
        history.clear()
        phoneTabs.clear()
        privateTabs.clear()
        archive = emptyList()
        phoneAllowsAds = emptySet()
        setup = Setup.CLASSIC
        library = Library.standalone()
        source = Source.UNSET
        open = null
        setupChanged()
    }

    /** For UI tests and demos: the computer's files, as if read from a folder. */
    fun loadForTests(setupText: String?, libraryText: String?) {
        changeSource(Source.FOLDER)
        take(SyncContents(setupText, libraryText))
    }

    companion object {
        fun siteKey(host: String): String = host.lowercase().removePrefix("www.")
    }
}
