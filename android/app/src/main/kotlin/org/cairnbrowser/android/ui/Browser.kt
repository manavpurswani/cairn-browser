package org.cairnbrowser.android.ui

import android.view.ViewGroup
import androidx.activity.compose.BackHandler
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.imePadding
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.outlined.ArrowBack
import androidx.compose.material.icons.automirrored.outlined.ArrowForward
import androidx.compose.material.icons.automirrored.outlined.MenuBook
import androidx.compose.material.icons.outlined.Close
import androidx.compose.material.icons.outlined.ContentCopy
import androidx.compose.material.icons.outlined.DesktopWindows
import androidx.compose.material.icons.outlined.FormatQuote
import androidx.compose.material.icons.outlined.KeyboardArrowDown
import androidx.compose.material.icons.outlined.KeyboardArrowUp
import androidx.compose.material.icons.outlined.Lock
import androidx.compose.material.icons.outlined.MoreVert
import androidx.compose.material.icons.outlined.Refresh
import androidx.compose.material.icons.outlined.Search
import androidx.compose.material.icons.outlined.Share
import androidx.compose.material.icons.outlined.Shield
import androidx.compose.material.icons.outlined.TextDecrease
import androidx.compose.material.icons.outlined.TextIncrease
import androidx.compose.material.icons.outlined.VisibilityOff
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Checkbox
import androidx.compose.material3.DropdownMenu
import androidx.compose.material3.DropdownMenuItem
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.LinearProgressIndicator
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.snapshotFlow
import androidx.compose.foundation.text.input.rememberTextFieldState
import kotlinx.coroutines.flow.drop
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.focus.FocusRequester
import androidx.compose.ui.focus.focusRequester
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalFocusManager
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.viewinterop.AndroidView
import androidx.compose.ui.window.Dialog
import androidx.compose.ui.window.DialogProperties
import kotlinx.coroutines.launch
import org.cairnbrowser.android.Article
import org.cairnbrowser.android.Cairn
import org.cairnbrowser.android.OpenTab
import org.cairnbrowser.android.R
import org.cairnbrowser.android.TabSession
import org.cairnbrowser.android.done
import org.cairnbrowser.core.Cite
import org.cairnbrowser.core.WebAddress
import org.cairnbrowser.core.isNavigable
import org.mozilla.geckoview.AllowOrDeny
import org.mozilla.geckoview.GeckoResult
import org.mozilla.geckoview.GeckoSession
import org.mozilla.geckoview.GeckoSessionSettings
import org.mozilla.geckoview.GeckoView
import java.time.LocalDate

/** A page: the toolbar on top (badge, back, forward, address, menu), the page under it. */
@Composable
fun BrowserScreen(cairn: Cairn) {
    val tab = cairn.current ?: return
    val open = cairn.open ?: return
    val p = LocalPalette.current
    val space = cairn.space(open.spaceId) ?: cairn.currentSpace
    val tint = if (tab.isPrivate) Palette.PRIVATE else tintOf(space.tint)
    var editing by remember(tab.key) { mutableStateOf(false) }
    var typing by remember { mutableStateOf("") }
    var finding by remember(tab.key) { mutableStateOf(false) }
    var reader by remember { mutableStateOf<Article?>(null) }
    var noArticle by remember { mutableStateOf(false) }
    val scope = rememberCoroutineScope()

    BackHandler {
        when {
            // Back leaves full screen first, before it goes back a page.
            cairn.fullscreen -> tab.session.exitFullScreen()
            editing -> editing = false
            finding -> { tab.session.finder.clear(); finding = false }
            tab.canGoBack -> tab.session.goBack()
            else -> cairn.closeOpen()
        }
    }

    Column(Modifier.fillMaxSize().background(p.chrome(tint))) {
        if (!cairn.fullscreen) {
            Toolbar(cairn, tab, open, tint, editing, { editing = it }, { typing = it }, onFind = { finding = true }, onReader = {
                scope.launch {
                    val a = tab.article()
                    if (a == null) noArticle = true else reader = a
                }
            })
            Box(Modifier.fillMaxWidth().height(2.dp)) {
                if (tab.loading) LinearProgressIndicator(progress = { tab.progress / 100f }, modifier = Modifier.fillMaxWidth(), color = p.accent, trackColor = Color.Transparent)
            }
            if (finding) FindBar(tab) { tab.session.finder.clear(); finding = false }
        }
        Box(Modifier.weight(1f).fillMaxWidth()) {
            Page(tab)
            if (editing && typing.isNotBlank()) {
                Suggestions(cairn, typing, { pick -> editing = false; cairn.go(pick, tab.isPrivate) }, Modifier.align(Alignment.TopCenter).fillMaxWidth().padding(12.dp))
            }
        }
        if (!cairn.fullscreen) Spacer(Modifier.navigationBarsPadding())
    }

    reader?.let { a -> ReaderDialog(cairn, a, tab) { reader = null } }
    if (noArticle) {
        AlertDialog(
            onDismissRequest = { noArticle = false },
            confirmButton = { TextButton(onClick = { noArticle = false }) { Text(stringResource(android.R.string.ok)) } },
            title = { Text(stringResource(R.string.no_article)) },
            text = { Text(stringResource(R.string.no_article_body)) },
        )
    }
}

/** The page itself. One GeckoView, showing whichever tab is open. */
@Composable
private fun Page(tab: TabSession) {
    AndroidView(
        factory = { ctx -> GeckoView(ctx).apply { layoutParams = ViewGroup.LayoutParams(-1, -1) } },
        update = { view ->
            if (view.session !== tab.session) {
                view.releaseSession()
                tab.ensureOpen()
                view.setSession(tab.session)
            }
            tab.session.setActive(true)
        },
        onRelease = { view -> view.releaseSession() },
        modifier = Modifier.fillMaxSize().testTag("page"),
    )
}

@Composable
private fun Toolbar(
    cairn: Cairn,
    tab: TabSession,
    open: OpenTab,
    tint: Color,
    editing: Boolean,
    setEditing: (Boolean) -> Unit,
    setTyping: (String) -> Unit,
    onFind: () -> Unit,
    onReader: () -> Unit,
) {
    val p = LocalPalette.current
    val focus = remember { FocusRequester() }
    val focusManager = LocalFocusManager.current
    val space = cairn.space(open.spaceId) ?: cairn.currentSpace
    Row(Modifier.fillMaxWidth().statusBarsPadding().padding(horizontal = 4.dp, vertical = 6.dp), verticalAlignment = Alignment.CenterVertically) {
        if (!editing) {
            IconButton(onClick = { cairn.closeOpen() }, modifier = Modifier.testTag("spaces")) {
                if (tab.isPrivate) Icon(Icons.Outlined.VisibilityOff, stringResource(R.string.private_tab), tint = Palette.PRIVATE)
                else Box { Badge(space.badge, tint, 26) }
            }
            IconButton(onClick = { tab.session.goBack() }, enabled = tab.canGoBack) {
                Icon(Icons.AutoMirrored.Outlined.ArrowBack, stringResource(R.string.back), tint = if (tab.canGoBack) p.ink else p.line)
            }
            IconButton(onClick = { tab.session.goForward() }, enabled = tab.canGoForward) {
                Icon(Icons.AutoMirrored.Outlined.ArrowForward, stringResource(R.string.forward), tint = if (tab.canGoForward) p.ink else p.line)
            }
        }
        Row(
            Modifier.weight(1f).height(42.dp).background(p.surface, p.corner(12)).padding(start = 12.dp, end = 2.dp),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            if (editing) {
                LaunchedEffect(Unit) { focus.requestFocus() }
                AddressField(
                    cairn, tab.url, stringResource(R.string.search_or_go, cairn.setup.search.engine.label()), focus,
                    onFocusChange = { if (!it) setEditing(false) }, onTextChange = setTyping,
                    onGo = { text -> focusManager.clearFocus(); setEditing(false); cairn.go(text, tab.isPrivate) },
                    modifier = Modifier.weight(1f),
                )
                IconButton(onClick = { setEditing(false) }) { Icon(Icons.Outlined.Close, stringResource(R.string.cancel), tint = p.secondaryInk) }
            } else {
                val host = WebAddress.parse(tab.url)?.host?.removePrefix("www.") ?: ""
                val label = stringResource(R.string.address_label, host)
                if (tab.url.startsWith("https://")) Icon(Icons.Outlined.Lock, null, tint = p.secondaryInk, modifier = Modifier.size(14.dp))
                Text(
                    host.ifEmpty { tab.url },
                    Modifier.weight(1f).padding(start = 6.dp).clickable(onClickLabel = label) { setTyping(""); setEditing(true) }.testTag("address-shown"),
                    color = p.ink, style = MaterialTheme.typography.bodyMedium, maxLines = 1, overflow = TextOverflow.Ellipsis,
                )
                IconButton(onClick = { if (tab.loading) tab.session.stop() else tab.session.reload() }) {
                    Icon(if (tab.loading) Icons.Outlined.Close else Icons.Outlined.Refresh, stringResource(if (tab.loading) R.string.stop else R.string.reload), tint = p.secondaryInk)
                }
            }
        }
        if (!editing) PageMenu(cairn, tab, onFind, onReader)
    }
}

/** Share, copy, reader, find, citation, text size, blocking on this site, desktop site. */
@Composable
private fun PageMenu(cairn: Cairn, tab: TabSession, onFind: () -> Unit, onReader: () -> Unit) {
    val p = LocalPalette.current
    val context = activityContext()
    val scope = rememberCoroutineScope()
    var open by remember { mutableStateOf(false) }
    var cite by remember { mutableStateOf(false) }
    Box {
        IconButton(onClick = { open = true }, modifier = Modifier.testTag("page-actions")) { Icon(Icons.Outlined.MoreVert, stringResource(R.string.page_actions), tint = p.ink) }
        DropdownMenu(expanded = open, onDismissRequest = { open = false; cite = false }, containerColor = p.surface) {
            if (cite) {
                listOf("APA" to true, "MLA" to false).forEach { (name, apa) ->
                    DropdownMenuItem(text = { Text(name) }, onClick = {
                        open = false; cite = false
                        scope.launch {
                            val meta = tab.pageMeta() ?: return@launch cairn.show(context.getString(R.string.citation_failed))
                            copy(context, if (apa) Cite.apa(meta) else Cite.mla(meta, LocalDate.now()))
                            cairn.show(context.getString(R.string.citation_copied, name))
                        }
                    })
                }
                return@DropdownMenu
            }
            // Text size: smaller, the size now (tap for the Setup's), bigger.
            Row(Modifier.padding(horizontal = 8.dp), verticalAlignment = Alignment.CenterVertically) {
                IconButton(onClick = { tab.stepText(-1) }) { Icon(Icons.Outlined.TextDecrease, stringResource(R.string.smaller_text)) }
                Text(
                    "${Math.round(tab.zoom * 100)}%",
                    Modifier.weight(1f, fill = false).clickable { tab.stepText(null) }.padding(horizontal = 12.dp, vertical = 8.dp).testTag("text-size"),
                    style = MaterialTheme.typography.labelLarge,
                )
                IconButton(onClick = { tab.stepText(1) }, modifier = Modifier.testTag("bigger-text")) { Icon(Icons.Outlined.TextIncrease, stringResource(R.string.bigger_text)) }
            }
            HorizontalDivider(color = p.line)
            DropdownMenuItem(text = { Text(stringResource(R.string.share)) }, leadingIcon = { Icon(Icons.Outlined.Share, null) }, onClick = { open = false; share(context, tab.url) })
            DropdownMenuItem(text = { Text(stringResource(R.string.copy_link)) }, leadingIcon = { Icon(Icons.Outlined.ContentCopy, null) }, onClick = {
                open = false; copy(context, tab.url); cairn.show(context.getString(R.string.link_copied))
            })
            DropdownMenuItem(text = { Text(stringResource(R.string.reader)) }, leadingIcon = { Icon(Icons.AutoMirrored.Outlined.MenuBook, null) }, onClick = { open = false; onReader() }, modifier = Modifier.testTag("reader"))
            DropdownMenuItem(text = { Text(stringResource(R.string.find_on_page)) }, leadingIcon = { Icon(Icons.Outlined.Search, null) }, onClick = { open = false; onFind() }, modifier = Modifier.testTag("find"))
            DropdownMenuItem(text = { Text(stringResource(R.string.copy_citation)) }, leadingIcon = { Icon(Icons.Outlined.FormatQuote, null) }, onClick = { cite = true }, modifier = Modifier.testTag("cite"))
            HorizontalDivider(color = p.line)
            if (cairn.setup.blockAds && tab.host.isNotEmpty()) {
                val on = !cairn.allowsAds(tab.host)
                val fromSetup = cairn.setup.allowsAds(tab.host)
                DropdownMenuItem(
                    text = { Text(stringResource(if (fromSetup) R.string.ads_allowed_by_setup else R.string.block_ads_here)) },
                    leadingIcon = { Icon(Icons.Outlined.Shield, null) },
                    trailingIcon = { if (!fromSetup) Checkbox(checked = on, onCheckedChange = null) },
                    enabled = !fromSetup,
                    onClick = { open = false; cairn.setBlocking(!on, tab) },
                )
            }
            DropdownMenuItem(
                text = { Text(stringResource(R.string.desktop_site)) },
                leadingIcon = { Icon(Icons.Outlined.DesktopWindows, null) },
                trailingIcon = { Checkbox(checked = tab.desktop, onCheckedChange = null) },
                onClick = { open = false; tab.setDesktopSite(!tab.desktop) },
            )
        }
    }
}

@Composable
private fun FindBar(tab: TabSession, onClose: () -> Unit) {
    val p = LocalPalette.current
    val focus = remember { FocusRequester() }
    val state = rememberTextFieldState()
    val text = state.text.toString()
    var result by remember { mutableStateOf<GeckoSession.FinderResult?>(null) }
    fun find(query: String?, backwards: Boolean = false) {
        tab.session.finder.displayFlags = GeckoSession.FINDER_DISPLAY_HIGHLIGHT_ALL
        tab.session.finder.find(query, if (backwards) GeckoSession.FINDER_FIND_BACKWARDS else 0).accept { result = it }
    }
    LaunchedEffect(Unit) { focus.requestFocus() }
    LaunchedEffect(state) {
        snapshotFlow { state.text.toString() }.drop(1).collect { if (it.isEmpty()) { tab.session.finder.clear(); result = null } else find(it) }
    }
    Row(Modifier.fillMaxWidth().background(p.surface).imePadding().padding(horizontal = 12.dp, vertical = 4.dp), verticalAlignment = Alignment.CenterVertically) {
        androidx.compose.foundation.text.BasicTextField(
            state = state,
            lineLimits = androidx.compose.foundation.text.input.TextFieldLineLimits.SingleLine,
            textStyle = MaterialTheme.typography.bodyLarge.copy(color = p.ink),
            cursorBrush = androidx.compose.ui.graphics.SolidColor(p.accent),
            modifier = Modifier.weight(1f).focusRequester(focus).testTag("find-field"),
            decorator = { inner -> Box { if (text.isEmpty()) Text(stringResource(R.string.find_on_page), color = p.secondaryInk); inner() } },
        )
        result?.let { r -> Text(if (r.found) "${r.current}/${r.total}" else "0/0", color = p.secondaryInk, style = MaterialTheme.typography.labelMedium, modifier = Modifier.testTag("find-count")) }
        IconButton(onClick = { find(null, backwards = true) }, enabled = text.isNotEmpty()) { Icon(Icons.Outlined.KeyboardArrowUp, stringResource(R.string.previous)) }
        IconButton(onClick = { find(null) }, enabled = text.isNotEmpty()) { Icon(Icons.Outlined.KeyboardArrowDown, stringResource(R.string.next)) }
        IconButton(onClick = onClose) { Icon(Icons.Outlined.Close, stringResource(R.string.done)) }
    }
}

/**
 * Reader view: the article alone, in Cairn's reading style, with JavaScript off and nothing
 * but images allowed to load. Links you tap open as tabs.
 */
@Composable
private fun ReaderDialog(cairn: Cairn, a: Article, from: TabSession, onClose: () -> Unit) {
    val p = LocalPalette.current
    val html = remember(a, p.dark) { readerHtml(a, p.dark, cairn.setup.font) }
    val session = remember(a) {
        GeckoSession(GeckoSessionSettings.Builder().usePrivateMode(true).allowJavascript(false).build()).apply {
            navigationDelegate = object : GeckoSession.NavigationDelegate {
                override fun onLoadRequest(session: GeckoSession, request: GeckoSession.NavigationDelegate.LoadRequest): GeckoResult<AllowOrDeny> {
                    if (request.uri.startsWith("data:")) return done(AllowOrDeny.ALLOW)
                    if (isNavigable(request.uri)) {
                        onClose()
                        cairn.addTab(request.uri, from.spaceId, isPrivate = from.isPrivate)
                    }
                    return done(AllowOrDeny.DENY)
                }
            }
            open(cairn.engine.runtime)
            load(GeckoSession.Loader().data(html.toByteArray(), "text/html"))
        }
    }
    DisposableEffect(session) { onDispose { session.close() } }
    Dialog(onDismissRequest = onClose, properties = DialogProperties(usePlatformDefaultWidth = false, decorFitsSystemWindows = false)) {
        Surface(color = if (p.dark) Color(0xFF15181C) else Color(0xFFF8F9FA), modifier = Modifier.fillMaxSize()) {
            Column(Modifier.statusBarsPadding().navigationBarsPadding()) {
                Row(Modifier.fillMaxWidth().padding(horizontal = 4.dp), verticalAlignment = Alignment.CenterVertically) {
                    IconButton(onClick = onClose) { Icon(Icons.Outlined.Close, stringResource(R.string.done), tint = p.ink) }
                    Text(a.title, Modifier.weight(1f).testTag("reader-title"), color = p.ink, style = MaterialTheme.typography.titleSmall, maxLines = 1, overflow = TextOverflow.Ellipsis)
                }
                AndroidView(
                    factory = { ctx -> GeckoView(ctx).apply { setSession(session) } },
                    onRelease = { it.releaseSession() },
                    modifier = Modifier.fillMaxSize(),
                )
            }
        }
    }
}

/** The desktop's readerHtml (src/main/reader.ts), sized for a phone, as on the iPhone. */
fun readerHtml(a: Article, dark: Boolean, font: org.cairnbrowser.core.ThemeFont): String {
    val ink = if (dark) "#eef0f2" else "#1a1d21"
    val muted = if (dark) "#9aa1ab" else "#6b665e"
    val bg = if (dark) "#15181c" else "#f8f9fa"
    val accent = if (dark) "#e8846c" else "#b4432a"
    val face = when (font) {
        org.cairnbrowser.core.ThemeFont.MONO -> "ui-monospace, \"Roboto Mono\", monospace"
        else -> "system-ui, Roboto, sans-serif"
    }
    fun esc(s: String) = s.replace("&", "&amp;").replace("<", "&lt;").replace(">", "&gt;").replace("\"", "&quot;")
    val meta = listOf(a.byline, a.site).filter { it.isNotBlank() }.joinToString(" · ") { esc(it) }
    return """<!doctype html><html><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src https: data:; style-src 'unsafe-inline'; media-src https:">
<base href="${esc(a.url)}">
<title>${esc(a.title)}</title>
<style>
  html { background: $bg; color: $ink; }
  body { font: 19px/1.6 Georgia, "Noto Serif", serif; max-width: 38rem; margin: 0 auto; padding: 24px 20px 64px; overflow-wrap: break-word; }
  h1 { font: 700 28px/1.2 $face; letter-spacing: -0.01em; margin: 0 0 8px; }
  .meta { font: 14px/1.4 $face; color: $muted; margin-bottom: 28px; }
  h2, h3, h4 { font-family: $face; line-height: 1.3; margin-top: 1.6em; }
  a { color: $accent; }
  img, video, figure { max-width: 100%; height: auto; }
  figure { margin: 1.2em 0; }
  figcaption { font: 14px/1.4 $face; color: $muted; }
  pre, code { font: 15px/1.5 ui-monospace, "Roboto Mono", monospace; white-space: pre-wrap; }
  blockquote { margin: 1.2em 0; padding-left: 1em; border-left: 3px solid $muted; color: $muted; }
  table { border-collapse: collapse; display: block; overflow-x: auto; } td, th { border: 1px solid $muted; padding: 4px 8px; }
</style></head><body>
<h1>${esc(a.title)}</h1>
${if (meta.isEmpty()) "" else "<p class=\"meta\">$meta</p>"}
${a.content}
</body></html>"""
}
