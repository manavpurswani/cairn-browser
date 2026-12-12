package org.cairnbrowser.android.ui

import android.content.Intent
import android.net.Uri
import android.text.format.DateUtils
import androidx.activity.compose.BackHandler
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.outlined.ArrowBack
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.res.pluralStringResource
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import kotlinx.coroutines.launch
import org.cairnbrowser.android.BuildConfig
import org.cairnbrowser.android.Cairn
import org.cairnbrowser.android.MainActivity
import org.cairnbrowser.android.R
import org.cairnbrowser.android.Source

/** Where the computer's files come from, blocking, history, the archive, and what Cairn is made of. */
@Composable
fun SettingsScreen(cairn: Cairn, activity: MainActivity, onBack: () -> Unit) {
    val p = LocalPalette.current
    val scope = rememberCoroutineScope()
    var confirmClear by remember { mutableStateOf(false) }
    var confirmDisconnect by remember { mutableStateOf(false) }
    BackHandler(onBack = onBack)
    Column(Modifier.fillMaxSize().background(p.stone).statusBarsPadding()) {
        Row(Modifier.fillMaxWidth().padding(4.dp), verticalAlignment = Alignment.CenterVertically) {
            IconButton(onClick = onBack) { Icon(Icons.AutoMirrored.Outlined.ArrowBack, stringResource(R.string.back), tint = p.ink) }
            Text(stringResource(R.string.settings), style = MaterialTheme.typography.titleLarge, color = p.ink)
        }
        LazyColumn(Modifier.fillMaxSize().padding(horizontal = 16.dp).navigationBarsPadding()) {
            item {
                Section(stringResource(R.string.your_computer)) {
                    val status = when (cairn.source) {
                        Source.DRIVE -> stringResource(R.string.reading_drive)
                        Source.FOLDER -> stringResource(R.string.reading_folder)
                        else -> stringResource(R.string.not_connected)
                    }
                    Line(status, cairn.lastRead?.let { stringResource(R.string.last_read, DateUtils.getRelativeTimeSpanString(it).toString()) } ?: cairn.problem)
                    if (cairn.source == Source.DRIVE || cairn.source == Source.FOLDER) {
                        Action(stringResource(if (cairn.refreshing) R.string.reading else R.string.read_again)) { scope.launch { cairn.refresh() } }
                        Action(stringResource(R.string.disconnect), danger = true) { confirmDisconnect = true }
                    } else {
                        Action(stringResource(R.string.sync_google_drive)) { activity.connectDrive() }
                        Action(stringResource(R.string.use_folder)) { activity.chooseFolder() }
                    }
                    Hint(stringResource(R.string.computer_hint))
                }
            }
            item {
                Section(stringResource(R.string.blocking)) {
                    Line(stringResource(if (cairn.setup.blockAds) R.string.blocking_on else R.string.blocking_off), stringResource(R.string.set_on_computer))
                    if (cairn.phoneAllowsAds.isNotEmpty()) {
                        Line(pluralStringResource(R.plurals.sites_off_here, cairn.phoneAllowsAds.size, cairn.phoneAllowsAds.size), cairn.phoneAllowsAds.sorted().joinToString(", "))
                        Action(stringResource(R.string.block_everywhere_again)) { cairn.blockEverywhereAgain() }
                    }
                }
            }
            item {
                Section(stringResource(R.string.history)) {
                    Line(
                        if (cairn.setup.history) pluralStringResource(R.plurals.pages_remembered, cairn.history.visits.size, cairn.history.visits.size) else stringResource(R.string.history_off),
                        stringResource(if (cairn.setup.searchSuggestions) R.string.suggestions_on else R.string.suggestions_off),
                    )
                    if (cairn.history.visits.isNotEmpty()) Action(stringResource(R.string.clear_history), danger = true) { confirmClear = true }
                }
            }
            item {
                Section(stringResource(R.string.archive)) {
                    val hours = cairn.setup.archiveAfterHours
                    Line(
                        if (hours == 0) stringResource(R.string.archive_never) else pluralStringResource(R.plurals.archive_after, hours, hours),
                        stringResource(R.string.set_on_computer),
                    )
                }
            }
            if (cairn.archive.isNotEmpty()) {
                items(cairn.archive, key = { it.id }) { t ->
                    PageRow(t.title, t.url, tintOf(cairn.currentSpace.tint), Modifier.background(p.surface).clickable { cairn.reopen(t); onBack() })
                }
                item { Action(stringResource(R.string.clear_archive), danger = true) { cairn.clearArchive() } }
            }
            item {
                Section(stringResource(R.string.about)) {
                    Line("Cairn ${BuildConfig.VERSION_NAME}", stringResource(R.string.about_body))
                    Action(stringResource(R.string.privacy)) { activity.startActivity(Intent(Intent.ACTION_VIEW, Uri.parse("https://cairnbrowser.com/privacy.html"))) }
                    Action(stringResource(R.string.source_code)) { activity.startActivity(Intent(Intent.ACTION_VIEW, Uri.parse("https://github.com/manavpurswani/cairn-browser"))) }
                }
                Spacer(Modifier.height(32.dp))
            }
        }
    }
    if (confirmClear) {
        AlertDialog(
            onDismissRequest = { confirmClear = false },
            title = { Text(stringResource(R.string.clear_history_q)) },
            text = { Text(stringResource(R.string.clear_history_body)) },
            confirmButton = { TextButton(onClick = { cairn.history.clear(); confirmClear = false }) { Text(stringResource(R.string.clear_history), color = p.accent) } },
            dismissButton = { TextButton(onClick = { confirmClear = false }) { Text(stringResource(R.string.cancel)) } },
        )
    }
    if (confirmDisconnect) {
        AlertDialog(
            onDismissRequest = { confirmDisconnect = false },
            title = { Text(stringResource(R.string.disconnect_q)) },
            text = { Text(stringResource(R.string.disconnect_body)) },
            confirmButton = { TextButton(onClick = { cairn.disconnect(); confirmDisconnect = false }) { Text(stringResource(R.string.disconnect), color = p.accent) } },
            dismissButton = { TextButton(onClick = { confirmDisconnect = false }) { Text(stringResource(R.string.cancel)) } },
        )
    }
}

@Composable
private fun Section(title: String, content: @Composable () -> Unit) {
    val p = LocalPalette.current
    Text(title, Modifier.padding(start = 4.dp, top = 20.dp, bottom = 8.dp), style = MaterialTheme.typography.labelLarge, color = p.secondaryInk)
    Column(Modifier.fillMaxWidth().background(p.surface, p.corner(14))) { content() }
}

@Composable
private fun Line(title: String, detail: String?) {
    val p = LocalPalette.current
    Column(Modifier.fillMaxWidth().padding(horizontal = 16.dp, vertical = 12.dp)) {
        Text(title, color = p.ink, style = MaterialTheme.typography.bodyLarge)
        if (!detail.isNullOrBlank()) Text(detail, color = p.secondaryInk, style = MaterialTheme.typography.bodySmall, maxLines = 4, overflow = TextOverflow.Ellipsis)
    }
}

@Composable
private fun Action(label: String, danger: Boolean = false, onClick: () -> Unit) {
    val p = LocalPalette.current
    HorizontalDivider(color = p.line)
    Text(
        label,
        Modifier.fillMaxWidth().clickable(onClick = onClick).padding(horizontal = 16.dp, vertical = 14.dp).testTag("action-$label"),
        color = if (danger) Color(0xFFC0392B).takeIf { !p.dark } ?: Color(0xFFE8846C) else p.accent,
        style = MaterialTheme.typography.bodyLarge,
    )
}

@Composable
private fun Hint(text: String) {
    val p = LocalPalette.current
    HorizontalDivider(color = p.line)
    Text(text, Modifier.padding(horizontal = 16.dp, vertical = 12.dp), color = p.secondaryInk, style = MaterialTheme.typography.bodySmall)
}
