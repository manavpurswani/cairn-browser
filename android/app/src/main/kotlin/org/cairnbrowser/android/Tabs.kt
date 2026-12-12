package org.cairnbrowser.android

import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import kotlinx.coroutines.CompletableDeferred
import kotlinx.coroutines.withTimeoutOrNull
import org.cairnbrowser.core.PageMeta
import org.cairnbrowser.core.TEXT_SIZES
import org.cairnbrowser.core.WebAddress
import org.cairnbrowser.core.isNavigable
import org.json.JSONObject
import org.mozilla.geckoview.AllowOrDeny
import org.mozilla.geckoview.GeckoResult
import org.mozilla.geckoview.GeckoSession
import org.mozilla.geckoview.GeckoSessionSettings
import org.mozilla.geckoview.WebExtension
import org.mozilla.geckoview.WebResponse

/** An article, as reader view shows it. */
data class Article(val title: String, val byline: String, val site: String, val content: String, val url: String)

/** What a long press on a page offers. */
data class PageContext(val tab: TabSession, val link: String?, val linkText: String?, val image: String?)

/**
 * One tab's page: a GeckoSession with the delegates Cairn needs, and the state the toolbar
 * shows. contextId keeps each account's cookies apart; private tabs keep nothing.
 */
class TabSession(
    private val cairn: Cairn,
    val key: String,
    val tabId: String,
    val spaceId: String?,
    val isPrivate: Boolean,
    contextId: String?,
) {
    val session: GeckoSession = GeckoSession(
        GeckoSessionSettings.Builder()
            .usePrivateMode(isPrivate)
            .apply { if (contextId != null && !isPrivate) contextId(contextId) }
            .useTrackingProtection(true)
            .suspendMediaWhenInactive(false)
            .build(),
    )

    var url by mutableStateOf("")
        private set
    var title by mutableStateOf("")
        private set
    var progress by mutableIntStateOf(0)
        private set
    var loading by mutableStateOf(false)
        private set
    var canGoBack by mutableStateOf(false)
        private set
    var canGoForward by mutableStateOf(false)
        private set
    var desktop by mutableStateOf(false)
        private set
    /** A size you picked for this tab, over the Setup's. */
    var textZoom by mutableStateOf<Double?>(null)
        private set
    var lastUsed = System.currentTimeMillis()

    private var port: WebExtension.Port? = null
    private val pending = mutableMapOf<Int, CompletableDeferred<JSONObject?>>()
    private var nextId = 1

    val host: String get() = WebAddress.parse(url)?.host ?: ""

    init {
        session.navigationDelegate = Navigation()
        session.progressDelegate = Progress()
        session.contentDelegate = Content()
        session.promptDelegate = cairn.prompts
        session.permissionDelegate = cairn.permissions
        cairn.engine.whenReady { ext ->
            session.webExtensionController.setMessageDelegate(ext, Messages(), Engine.NATIVE_APP)
        }
    }

    fun ensureOpen() {
        if (!session.isOpen) session.open(cairn.engine.runtime)
    }

    fun load(address: String) {
        ensureOpen()
        url = address
        session.loadUri(address)
    }

    /** The size a page here opens at: yours for this tab, else the Setup's for the site or space. */
    val zoom: Double get() = textZoom ?: cairn.zoomFor(host, spaceId)

    /** One step up or down the desktop's text sizes; null goes back to the Setup's. */
    fun stepText(direction: Int?) {
        if (direction == null) {
            textZoom = null
        } else {
            val current = zoom
            val next = if (direction > 0) TEXT_SIZES.firstOrNull { it > current + 0.001 } else TEXT_SIZES.lastOrNull { it < current - 0.001 }
            textZoom = next ?: return
        }
        sendStyle()
    }

    /** Sends the site's CSS and text size to the page. */
    fun sendStyle() {
        port?.postMessage(JSONObject().put("type", "style").put("css", cairn.siteCss(host)).put("zoom", zoom))
    }

    fun setDesktopSite(on: Boolean) {
        desktop = on
        session.settings.userAgentMode = if (on) GeckoSessionSettings.USER_AGENT_MODE_DESKTOP else GeckoSessionSettings.USER_AGENT_MODE_MOBILE
        session.settings.viewportMode = if (on) GeckoSessionSettings.VIEWPORT_MODE_DESKTOP else GeckoSessionSettings.VIEWPORT_MODE_MOBILE
        session.reload()
    }

    /** What the page says about itself, for a citation. */
    suspend fun pageMeta(): PageMeta? {
        val m = ask("meta")?.optJSONObject("meta") ?: return null
        return PageMeta(m.optString("title"), m.optString("site"), m.optString("url", url), m.optString("author"), m.optString("published"))
    }

    /** The page's article, or null when it has none long enough to read. */
    suspend fun article(): Article? {
        val a = ask("article")?.optJSONObject("article") ?: return null
        return Article(a.optString("title"), a.optString("byline"), a.optString("site"), a.optString("content"), a.optString("url", url))
    }

    private suspend fun ask(type: String): JSONObject? {
        val p = port ?: return null
        val id = nextId++
        val answer = CompletableDeferred<JSONObject?>()
        pending[id] = answer
        p.postMessage(JSONObject().put("type", type).put("id", id))
        return withTimeoutOrNull(5000) { answer.await() }.also { pending.remove(id) }
    }

    fun close() {
        pending.values.forEach { it.complete(null) }
        session.close()
    }

    private inner class Messages : WebExtension.MessageDelegate {
        override fun onConnect(port: WebExtension.Port) {
            this@TabSession.port = port
            port.setDelegate(object : WebExtension.PortDelegate {
                override fun onPortMessage(message: Any, port: WebExtension.Port) {
                    val msg = message as? JSONObject ?: return
                    when (msg.optString("type")) {
                        "hello" -> sendStyle()
                        "meta", "article" -> pending.remove(msg.optInt("id"))?.complete(msg)
                    }
                }

                override fun onDisconnect(port: WebExtension.Port) {
                    if (this@TabSession.port === port) this@TabSession.port = null
                }
            })
        }
    }

    private inner class Navigation : GeckoSession.NavigationDelegate {
        override fun onLocationChange(session: GeckoSession, url: String?, perms: MutableList<GeckoSession.PermissionDelegate.ContentPermission>, hasUserGesture: Boolean) {
            if (url == null) return
            this@TabSession.url = url
            cairn.pageChanged(this@TabSession)
        }

        override fun onCanGoBack(session: GeckoSession, canGoBack: Boolean) {
            this@TabSession.canGoBack = canGoBack
        }

        override fun onCanGoForward(session: GeckoSession, canGoForward: Boolean) {
            this@TabSession.canGoForward = canGoForward
        }

        override fun onLoadRequest(session: GeckoSession, request: GeckoSession.NavigationDelegate.LoadRequest): GeckoResult<AllowOrDeny> {
            val uri = request.uri
            // mailto:, tel:, maps and app links go to the app that handles them, and only when you tapped.
            if (!isNavigable(uri) && !uri.startsWith("data:") && !uri.startsWith("blob:") && !uri.startsWith("about:")) {
                if (request.hasUserGesture) cairn.openOutside(uri, this@TabSession)
                return done(AllowOrDeny.DENY)
            }
            // A link to a site another space claims opens there (routes), as on the computer.
            if (request.hasUserGesture && !request.isRedirect && cairn.route(uri, this@TabSession)) return done(AllowOrDeny.DENY)
            return done(AllowOrDeny.ALLOW)
        }

        override fun onSubframeLoadRequest(session: GeckoSession, request: GeckoSession.NavigationDelegate.LoadRequest): GeckoResult<AllowOrDeny> =
            done(if (request.uri.startsWith("file:") || request.uri.startsWith("content:")) AllowOrDeny.DENY else AllowOrDeny.ALLOW)

        override fun onNewSession(session: GeckoSession, uri: String): GeckoResult<GeckoSession>? =
            cairn.newWindow(this@TabSession, uri)?.let { done(it.session) }
    }

    private inner class Progress : GeckoSession.ProgressDelegate {
        override fun onPageStart(session: GeckoSession, url: String) {
            loading = true
            progress = 5
        }

        override fun onProgressChange(session: GeckoSession, progress: Int) {
            this@TabSession.progress = progress
        }

        override fun onPageStop(session: GeckoSession, success: Boolean) {
            loading = false
            progress = 100
            if (success) cairn.visited(this@TabSession)
        }
    }

    private inner class Content : GeckoSession.ContentDelegate {
        override fun onTitleChange(session: GeckoSession, title: String?) {
            this@TabSession.title = title ?: ""
            cairn.retitled(this@TabSession)
        }

        override fun onFullScreen(session: GeckoSession, fullScreen: Boolean) {
            cairn.fullscreen = fullScreen
            // A full-screen page hides Cairn's address bar and can look like anything: say how to leave.
            if (fullScreen) cairn.show(cairn.app.getString(R.string.fullscreen_leave))
        }

        override fun onCloseRequest(session: GeckoSession) {
            cairn.closeSession(this@TabSession)
        }

        override fun onContextMenu(session: GeckoSession, screenX: Int, screenY: Int, element: GeckoSession.ContentDelegate.ContextElement) {
            val link = element.linkUri?.takeIf { isNavigable(it) }
            val image = element.srcUri?.takeIf { element.type == GeckoSession.ContentDelegate.ContextElement.TYPE_IMAGE && isNavigable(it) }
            if (link != null || image != null) cairn.pageContext = PageContext(this@TabSession, link, element.linkText ?: element.title, image)
        }

        override fun onExternalResponse(session: GeckoSession, response: WebResponse) {
            cairn.download(response, isPrivate)
        }

        override fun onCrash(session: GeckoSession) = restart()

        override fun onKill(session: GeckoSession) = restart()

        private fun restart() {
            val at = url
            session.close()
            if (isNavigable(at)) load(at)
        }
    }

    companion object {
        /** The key a tab's page is kept under: an account's tab and a private tab never share one. */
        fun key(tabId: String, accountId: String, isPrivate: Boolean) = if (isPrivate) "private|$tabId" else "$accountId|$tabId"
    }
}
