package org.cairnbrowser.android.ui

import android.content.Context
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.text.BasicTextField
import androidx.compose.foundation.text.input.TextFieldLineLimits
import androidx.compose.foundation.text.input.TextFieldState
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.History
import androidx.compose.material.icons.outlined.Search
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.snapshotFlow
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.focus.FocusRequester
import androidx.compose.ui.focus.focusRequester
import androidx.compose.ui.focus.onFocusChanged
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.TextRange
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.drop
import org.cairnbrowser.android.Cairn
import org.cairnbrowser.core.WebAddress

@Composable
fun activityContext(): Context = LocalContext.current

fun Modifier.clickableRow(onClick: () -> Unit): Modifier = clickable(onClick = onClick)

/** A space's badge: its emoji, or its first letter on its tint. */
@Composable
fun Badge(text: String, tint: Color, size: Int = 28) {
    val p = LocalPalette.current
    Box(Modifier.size(size.dp).background(p.ground(tint), p.corner(size / 3)), contentAlignment = Alignment.Center) {
        Text(text, color = p.tintInk(tint), fontSize = (size * 0.48f).sp, fontWeight = FontWeight.SemiBold, maxLines = 1)
    }
}

/** A page's row: its title, and its site under it. The badge takes the title's first letter, as on iPhone. */
@Composable
fun PageRow(title: String, url: String, tint: Color, modifier: Modifier = Modifier, trailing: @Composable () -> Unit = {}) {
    val p = LocalPalette.current
    val host = WebAddress.parse(url)?.host?.removePrefix("www.") ?: url
    Row(modifier.fillMaxWidth().padding(horizontal = 16.dp, vertical = 10.dp), verticalAlignment = Alignment.CenterVertically) {
        Badge((title.ifBlank { host }).firstOrNull { it.isLetterOrDigit() }?.uppercase() ?: "•", tint, 32)
        Column(Modifier.weight(1f).padding(horizontal = 12.dp)) {
            Text(title.ifBlank { host }, color = p.ink, style = MaterialTheme.typography.bodyLarge, maxLines = 1, overflow = TextOverflow.Ellipsis)
            Text(host, color = p.secondaryInk, style = MaterialTheme.typography.bodySmall, maxLines = 1, overflow = TextOverflow.Ellipsis)
        }
        trailing()
    }
}

/**
 * The address field: what you type goes to a site, or to your search engine. Pages from your
 * history, and the engine's suggestions when the Setup turns them on, show while you type.
 */
@Composable
fun AddressField(
    cairn: Cairn,
    initial: String,
    placeholder: String,
    focus: FocusRequester,
    onFocusChange: (Boolean) -> Unit,
    onTextChange: (String) -> Unit,
    onGo: (String) -> Unit,
    modifier: Modifier = Modifier,
) {
    val p = LocalPalette.current
    // The current address starts selected, so typing replaces it.
    val state = remember(initial) { TextFieldState(initial, TextRange(0, initial.length)) }
    LaunchedEffect(state) {
        snapshotFlow { state.text.toString() }.drop(1).collect(onTextChange)
    }
    BasicTextField(
        state = state,
        lineLimits = TextFieldLineLimits.SingleLine,
        textStyle = MaterialTheme.typography.bodyLarge.copy(color = p.ink),
        cursorBrush = SolidColor(p.accent),
        keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Uri, imeAction = ImeAction.Go, autoCorrectEnabled = false),
        onKeyboardAction = { if (state.text.isNotBlank()) onGo(state.text.toString()) },
        modifier = modifier
            .focusRequester(focus)
            .onFocus(onFocusChange)
            .testTag("address")
            .semantics { contentDescription = placeholder },
        decorator = { inner ->
            Box(contentAlignment = Alignment.CenterStart) {
                if (state.text.isEmpty()) Text(placeholder, color = p.secondaryInk, style = MaterialTheme.typography.bodyLarge, maxLines = 1, overflow = TextOverflow.Ellipsis)
                inner()
            }
        },
    )
}

private fun Modifier.onFocus(f: (Boolean) -> Unit): Modifier = onFocusChanged { f(it.isFocused) }

@Composable
fun Suggestions(cairn: Cairn, text: String, onPick: (String) -> Unit, modifier: Modifier = Modifier) {
    val p = LocalPalette.current
    val visits = remember(text, cairn.history.visits, cairn.setup.history) { cairn.historyMatches(text) }
    var web by remember { mutableStateOf<List<String>>(emptyList()) }
    LaunchedEffect(text, cairn.setup.searchSuggestions) {
        web = emptyList()
        delay(180)
        web = cairn.webSuggestions(text)
    }
    if (visits.isEmpty() && web.isEmpty()) return
    Column(modifier.background(p.surface, p.corner(14)).padding(vertical = 6.dp).testTag("suggestions")) {
        visits.forEach { v ->
            Row(Modifier.fillMaxWidth().clickable { onPick(v.url) }.padding(horizontal = 14.dp, vertical = 10.dp), verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                Icon(Icons.Outlined.History, null, tint = p.secondaryInk, modifier = Modifier.size(18.dp))
                Column(Modifier.weight(1f)) {
                    Text(v.title.ifBlank { v.url }, color = p.ink, maxLines = 1, overflow = TextOverflow.Ellipsis, style = MaterialTheme.typography.bodyMedium)
                    Text(WebAddress.parse(v.url)?.host?.removePrefix("www.") ?: v.url, color = p.secondaryInk, maxLines = 1, style = MaterialTheme.typography.bodySmall)
                }
            }
        }
        web.forEach { s ->
            Row(Modifier.fillMaxWidth().clickable { onPick(s) }.padding(horizontal = 14.dp, vertical = 10.dp), verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                Icon(Icons.Outlined.Search, null, tint = p.secondaryInk, modifier = Modifier.size(18.dp))
                Text(s, color = p.ink, maxLines = 1, overflow = TextOverflow.Ellipsis, style = MaterialTheme.typography.bodyMedium)
            }
        }
    }
}

/** The engine's name, for the address bar's hint. */
@Composable
fun org.cairnbrowser.core.SearchEngine.label(): String = when (this) {
    org.cairnbrowser.core.SearchEngine.DUCKDUCKGO -> "DuckDuckGo"
    org.cairnbrowser.core.SearchEngine.STARTPAGE -> "Startpage"
    org.cairnbrowser.core.SearchEngine.BRAVE -> "Brave"
    org.cairnbrowser.core.SearchEngine.GOOGLE -> "Google"
    org.cairnbrowser.core.SearchEngine.KAGI -> "Kagi"
    org.cairnbrowser.core.SearchEngine.ECOSIA -> "Ecosia"
    org.cairnbrowser.core.SearchEngine.CUSTOM -> androidx.compose.ui.res.stringResource(org.cairnbrowser.android.R.string.your_search_engine)
}
