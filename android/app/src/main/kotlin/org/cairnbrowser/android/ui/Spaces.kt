package org.cairnbrowser.android.ui

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.imePadding
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.LazyRow
import androidx.compose.foundation.lazy.items
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.outlined.ArrowForward
import androidx.compose.material.icons.outlined.Close
import androidx.compose.material.icons.outlined.Folder
import androidx.compose.material.icons.outlined.FolderOpen
import androidx.compose.material.icons.outlined.Inventory2
import androidx.compose.material.icons.outlined.Settings
import androidx.compose.material.icons.outlined.VisibilityOff
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateMapOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.focus.FocusRequester
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalFocusManager
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.res.pluralStringResource
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.role
import androidx.compose.ui.semantics.selected
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import kotlinx.coroutines.launch
import org.cairnbrowser.android.Cairn
import org.cairnbrowser.android.R
import org.cairnbrowser.core.Item

/** Home: your spaces along the top, the space's favorites, pinned tabs and this phone's tabs, and the address bar at the bottom. */
@Composable
fun SpacesScreen(cairn: Cairn, onSettings: () -> Unit) {
    val p = LocalPalette.current
    val space = cairn.currentSpace
    val tint = tintOf(space.tint)
    var typing by remember { mutableStateOf("") }
    var focused by remember { mutableStateOf(false) }
    var isPrivate by rememberSaveable { mutableStateOf(false) }
    val focus = remember { FocusRequester() }
    val focusManager = LocalFocusManager.current
    val scope = rememberCoroutineScope()
    LaunchedEffect(cairn.focusAddress) {
        if (cairn.focusAddress) {
            focus.requestFocus()
            cairn.focusAddress = false
        }
    }
    fun go(text: String) {
        focusManager.clearFocus()
        typing = ""
        cairn.go(text, isPrivate)
    }

    Column(Modifier.fillMaxSize().background(p.chrome(if (isPrivate) Palette.PRIVATE else tint)).statusBarsPadding()) {
        // The spaces, one chip each.
        Row(Modifier.fillMaxWidth().padding(start = 8.dp, top = 6.dp), verticalAlignment = Alignment.CenterVertically) {
            LazyRow(Modifier.weight(1f), horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                items(cairn.library.spaces, key = { it.id }) { s ->
                    val on = s.id == space.id
                    val t = tintOf(s.tint)
                    Row(
                        Modifier
                            .background(if (on) p.surface else Color.Transparent, p.corner(12))
                            .clickable { cairn.selectSpace(s.id) }
                            .semantics { role = Role.Tab; selected = on }
                            .padding(horizontal = 10.dp, vertical = 7.dp),
                        verticalAlignment = Alignment.CenterVertically,
                    ) {
                        Badge(s.badge, t, 24)
                        Spacer(Modifier.width(8.dp))
                        Text(s.name, color = if (on) p.ink else p.secondaryInk, style = MaterialTheme.typography.labelLarge, fontWeight = if (on) FontWeight.SemiBold else FontWeight.Normal)
                    }
                }
            }
            IconButton(onClick = onSettings) { Icon(Icons.Outlined.Settings, stringResource(R.string.settings), tint = p.secondaryInk) }
        }
        cairn.problem?.let { problem ->
            Row(Modifier.fillMaxWidth().padding(12.dp).background(p.surface, p.corner(12)).padding(horizontal = 14.dp, vertical = 8.dp), verticalAlignment = Alignment.CenterVertically) {
                Text(problem, color = p.ink, style = MaterialTheme.typography.bodyMedium, modifier = Modifier.weight(1f))
                TextButton(onClick = { scope.launch { cairn.refresh() } }) { Text(stringResource(R.string.try_again)) }
            }
        }

        Box(Modifier.weight(1f)) {
            SpaceContents(cairn, tint)
            if (focused && typing.isNotBlank()) {
                Suggestions(cairn, typing, ::go, Modifier.align(Alignment.BottomCenter).fillMaxWidth().padding(horizontal = 12.dp, vertical = 8.dp))
            }
        }

        // The address bar, where your thumb is.
        Surface(color = p.surface, modifier = Modifier.fillMaxWidth()) {
            Row(
                Modifier.navigationBarsPadding().imePadding().padding(horizontal = 12.dp, vertical = 10.dp),
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Row(
                    Modifier.weight(1f).height(46.dp).background(p.stone, p.corner(14))
                        .then(if (isPrivate) Modifier.border(1.5.dp, Palette.PRIVATE, p.corner(14)) else Modifier)
                        .padding(horizontal = 14.dp),
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    AddressField(
                        cairn, "", stringResource(R.string.search_or_go, cairn.setup.search.engine.label()), focus,
                        onFocusChange = { focused = it }, onTextChange = { typing = it }, onGo = ::go, modifier = Modifier.weight(1f),
                    )
                    if (typing.isNotBlank()) IconButton(onClick = { go(typing) }, modifier = Modifier.size(32.dp)) {
                        Icon(Icons.AutoMirrored.Outlined.ArrowForward, stringResource(R.string.go), tint = p.accent)
                    }
                }
                Spacer(Modifier.width(8.dp))
                val privateLabel = stringResource(R.string.private_tab)
                IconButton(
                    onClick = { isPrivate = !isPrivate },
                    modifier = Modifier.background(if (isPrivate) Palette.PRIVATE else Color.Transparent, p.corner(12))
                        .semantics { contentDescription = privateLabel; selected = isPrivate }.testTag("private-toggle"),
                ) { Icon(Icons.Outlined.VisibilityOff, null, tint = if (isPrivate) Color.White else p.secondaryInk) }
            }
        }
    }
}

@OptIn(ExperimentalLayoutApi::class)
@Composable
private fun SpaceContents(cairn: Cairn, tint: Color) {
    val p = LocalPalette.current
    val space = cairn.currentSpace
    val lib = cairn.library
    val openFolders = remember { mutableStateMapOf<String, Boolean>() }
    val favorites = lib.tabs(lib.favorites)
    val phone = cairn.tabs(space.id)
    val private = cairn.privateTabs(space.id)
    val nothing = favorites.isEmpty() && lib.sent.isEmpty() && space.pinned.isEmpty() && phone.isEmpty() && private.isEmpty()

    LazyColumn(Modifier.fillMaxSize().padding(horizontal = 12.dp), contentPadding = androidx.compose.foundation.layout.PaddingValues(vertical = 8.dp)) {
        if (favorites.isNotEmpty()) item("favorites") {
            FlowRow(Modifier.fillMaxWidth().padding(vertical = 6.dp), horizontalArrangement = Arrangement.spacedBy(8.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                favorites.forEach { t ->
                    Column(
                        Modifier.width(76.dp).background(p.surface, p.corner(12)).clickable { cairn.openLibraryTab(t) }.padding(vertical = 10.dp),
                        horizontalAlignment = Alignment.CenterHorizontally,
                    ) {
                        Badge(t.label.firstOrNull()?.uppercase() ?: "•", tint, 30)
                        Text(t.label, color = p.ink, style = MaterialTheme.typography.labelSmall, maxLines = 1, overflow = TextOverflow.Ellipsis, modifier = Modifier.padding(horizontal = 6.dp, vertical = 4.dp))
                    }
                }
            }
        }
        if (lib.sent.isNotEmpty()) {
            item("sent-head") { SectionHead(stringResource(R.string.sent_from_computer)) }
            items(lib.sent, key = { "sent ${it.key}" }) { t ->
                PageRow(t.title, t.url, tint, Modifier.background(p.surface, p.corner(12)).clickable { cairn.addTab(t.url, space.id) }) {}
                Spacer(Modifier.height(6.dp))
            }
        }
        if (space.pinned.isNotEmpty()) {
            item("pinned-head") { SectionHead(stringResource(R.string.pinned)) }
            item("pinned") {
                Column(Modifier.background(p.surface, p.corner(14))) { PinnedRows(cairn, space.pinned, tint, openFolders, 0) }
            }
        }
        if (phone.isNotEmpty()) {
            item("phone-head") {
                Row(verticalAlignment = Alignment.CenterVertically) {
                    SectionHead(pluralStringResource(R.plurals.tabs_on_phone, phone.size, phone.size), Modifier.weight(1f))
                    TextButton(onClick = { cairn.closeAll(space.id) }) { Text(stringResource(R.string.close_all), color = p.secondaryInk) }
                }
            }
            items(phone, key = { it.id }) { t ->
                PageRow(t.title, t.url, tint, Modifier.background(p.surface, p.corner(12)).clickable { cairn.openPhoneTab(t) }.testTag("tab-${t.id}")) {
                    IconButton(onClick = { cairn.close(t, space.id) }) { Icon(Icons.Outlined.Close, stringResource(R.string.close_tab), tint = p.secondaryInk) }
                }
                Spacer(Modifier.height(6.dp))
            }
        }
        if (private.isNotEmpty()) {
            item("private-head") {
                Row(verticalAlignment = Alignment.CenterVertically) {
                    SectionHead(stringResource(R.string.private_tabs), Modifier.weight(1f))
                    TextButton(onClick = { cairn.closeAllPrivate() }) { Text(stringResource(R.string.close_private), color = Palette.PRIVATE) }
                }
            }
            items(private, key = { it.id }) { t ->
                PageRow(t.title, t.url, Palette.PRIVATE, Modifier.background(p.surface, p.corner(12)).clickable { cairn.openPhoneTab(t, isPrivate = true) }) {
                    IconButton(onClick = { cairn.close(t, space.id) }) { Icon(Icons.Outlined.Close, stringResource(R.string.close_tab), tint = p.secondaryInk) }
                }
                Spacer(Modifier.height(6.dp))
            }
        }
        if (cairn.archive.isNotEmpty()) item("archive") {
            Row(Modifier.fillMaxWidth().padding(vertical = 12.dp), horizontalArrangement = Arrangement.Center) {
                Icon(Icons.Outlined.Inventory2, null, tint = p.secondaryInk, modifier = Modifier.size(16.dp))
                Spacer(Modifier.width(6.dp))
                Text(pluralStringResource(R.plurals.archived_count, cairn.archive.size, cairn.archive.size), color = p.secondaryInk, style = MaterialTheme.typography.bodySmall)
            }
        }
        if (nothing) item("empty") {
            Column(Modifier.fillMaxWidth().padding(top = 56.dp, start = 24.dp, end = 24.dp), horizontalAlignment = Alignment.CenterHorizontally) {
                Badge(space.badge, tint, 48)
                Spacer(Modifier.height(14.dp))
                Text(space.name, style = MaterialTheme.typography.titleMedium, color = p.ink)
                Spacer(Modifier.height(6.dp))
                Text(stringResource(R.string.empty_space), style = MaterialTheme.typography.bodyMedium, color = p.secondaryInk)
            }
        }
    }
}

@Composable
private fun SectionHead(text: String, modifier: Modifier = Modifier) {
    Text(text, modifier.padding(start = 4.dp, top = 14.dp, bottom = 6.dp), style = MaterialTheme.typography.labelLarge, color = LocalPalette.current.secondaryInk)
}

/** Pinned tabs and folders, folders opening in place. */
@Composable
private fun PinnedRows(cairn: Cairn, ids: List<String>, tint: Color, open: MutableMap<String, Boolean>, depth: Int) {
    val p = LocalPalette.current
    if (depth > 8) return
    ids.forEachIndexed { i, id ->
        when (val item = cairn.library.items[id]) {
            is Item.Tab -> PageRow(item.tab.label, item.tab.url, tint, Modifier.clickable { cairn.openLibraryTab(item.tab) }.padding(start = (depth * 16).dp))
            is Item.Dir -> {
                val isOpen = open[id] ?: item.folder.open
                Row(
                    Modifier.fillMaxWidth().clickable { open[id] = !isOpen }.padding(start = (16 + depth * 16).dp, end = 16.dp, top = 12.dp, bottom = 12.dp),
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    Icon(if (isOpen) Icons.Outlined.FolderOpen else Icons.Outlined.Folder, null, tint = p.tintInk(tint))
                    Spacer(Modifier.width(12.dp))
                    Text(item.folder.name, color = p.ink, style = MaterialTheme.typography.bodyLarge)
                }
                if (isOpen) PinnedRows(cairn, item.folder.children, tint, open, depth + 1)
            }
            null -> Unit
        }
        if (i < ids.lastIndex && depth == 0) HorizontalDivider(color = p.line, modifier = Modifier.padding(start = 60.dp))
    }
}
