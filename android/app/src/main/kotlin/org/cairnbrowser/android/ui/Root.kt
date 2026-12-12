package org.cairnbrowser.android.ui

import android.content.ClipData
import android.content.ClipboardManager
import android.content.Context
import android.content.Intent
import androidx.activity.SystemBarStyle
import androidx.activity.enableEdgeToEdge
import androidx.compose.animation.AnimatedVisibility
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.animation.slideInVertically
import androidx.compose.animation.slideOutVertically
import androidx.compose.animation.core.tween
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.safeDrawing
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.layout.windowInsetsPadding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.ContentCopy
import androidx.compose.material.icons.outlined.Image
import androidx.compose.material.icons.automirrored.outlined.OpenInNew
import androidx.compose.material.icons.outlined.Share
import androidx.compose.material.icons.outlined.VisibilityOff
import androidx.compose.material.icons.outlined.Workspaces
import androidx.compose.material3.Button
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.Icon
import androidx.compose.material3.ListItem
import androidx.compose.material3.ListItemDefaults
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.ModalBottomSheet
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.toArgb
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import org.cairnbrowser.android.Cairn
import org.cairnbrowser.android.MainActivity
import org.cairnbrowser.android.R
import org.cairnbrowser.android.Source

enum class Screen { HOME, SETTINGS }

@Composable
fun Root(cairn: Cairn, activity: MainActivity) {
    CairnTheme(cairn.setup) {
        val p = LocalPalette.current
        LaunchedEffect(p.dark, p.stone) {
            val bar = p.stone.toArgb()
            val style = if (p.dark) SystemBarStyle.dark(bar) else SystemBarStyle.light(bar, bar)
            activity.enableEdgeToEdge(statusBarStyle = style, navigationBarStyle = style)
        }
        var screen by rememberSaveable { mutableStateOf(Screen.HOME) }
        Box(Modifier.fillMaxSize().background(p.stone)) {
            when {
                cairn.source == Source.UNSET -> Welcome(cairn, activity)
                cairn.open != null -> BrowserScreen(cairn)
                screen == Screen.SETTINGS -> SettingsScreen(cairn, activity) { screen = Screen.HOME }
                else -> SpacesScreen(cairn) { screen = Screen.SETTINGS }
            }
            Toast(cairn.toast, Modifier.align(Alignment.BottomCenter))
            cairn.pageContext?.let { PageContextSheet(cairn, it) }
        }
    }
}

@Composable
private fun Toast(text: String?, modifier: Modifier) {
    AnimatedVisibility(
        visible = text != null,
        modifier = modifier.navigationBarsPadding().padding(bottom = 88.dp),
        enter = fadeIn(tween(160)) + slideInVertically(tween(200)) { it / 3 },
        exit = fadeOut(tween(140)),
    ) {
        val p = LocalPalette.current
        Surface(color = p.ink, contentColor = p.stone, shape = p.corner(14), modifier = Modifier.padding(horizontal = 24.dp).testTag("toast")) {
            Text(text ?: "", Modifier.padding(horizontal = 16.dp, vertical = 10.dp), style = MaterialTheme.typography.bodyMedium)
        }
    }
}

/** The first screen: where your computer's Setup and spaces come from. */
@Composable
private fun Welcome(cairn: Cairn, activity: MainActivity) {
    val p = LocalPalette.current
    Column(
        Modifier.fillMaxSize().windowInsetsPadding(WindowInsets.safeDrawing).verticalScroll(rememberScrollState()).padding(28.dp),
        verticalArrangement = Arrangement.Center,
    ) {
        Icon(painterResource(R.drawable.ic_cairn), null, Modifier.size(56.dp), tint = p.accent)
        Spacer(Modifier.height(20.dp))
        Text(stringResource(R.string.welcome_title), style = MaterialTheme.typography.headlineMedium, color = p.ink)
        Spacer(Modifier.height(10.dp))
        Text(stringResource(R.string.welcome_body), style = MaterialTheme.typography.bodyLarge, color = p.secondaryInk, modifier = Modifier.widthIn(max = 480.dp))
        Spacer(Modifier.height(28.dp))
        Button(onClick = { activity.connectDrive() }, modifier = Modifier.fillMaxWidth().testTag("welcome-drive"), shape = p.corner(12)) {
            Text(stringResource(R.string.sync_google_drive))
        }
        Text(stringResource(R.string.drive_hint), style = MaterialTheme.typography.bodySmall, color = p.secondaryInk, modifier = Modifier.padding(top = 8.dp, bottom = 16.dp))
        OutlinedButton(onClick = { activity.chooseFolder() }, modifier = Modifier.fillMaxWidth(), shape = p.corner(12)) {
            Text(stringResource(R.string.use_folder))
        }
        Text(stringResource(R.string.folder_hint), style = MaterialTheme.typography.bodySmall, color = p.secondaryInk, modifier = Modifier.padding(top = 8.dp, bottom = 16.dp))
        TextButton(onClick = { cairn.startWithoutComputer() }, modifier = Modifier.fillMaxWidth().testTag("welcome-phone")) {
            Text(stringResource(R.string.start_without_computer))
        }
    }
}

/** A long press on a link or picture. */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
private fun PageContextSheet(cairn: Cairn, c: org.cairnbrowser.android.PageContext) {
    val p = LocalPalette.current
    val context = activityContext()
    val dismiss = { cairn.pageContext = null }
    ModalBottomSheet(onDismissRequest = dismiss, containerColor = p.surface) {
        Column(Modifier.padding(bottom = 24.dp)) {
            val target = c.link ?: c.image ?: ""
            Text(
                c.linkText?.takeIf { it.isNotBlank() } ?: target,
                Modifier.padding(horizontal = 24.dp, vertical = 8.dp),
                style = MaterialTheme.typography.titleSmall, color = p.secondaryInk, maxLines = 2, overflow = TextOverflow.Ellipsis,
            )
            fun act(f: () -> Unit) { f(); dismiss() }
            if (c.link != null) {
                SheetRow(Icons.AutoMirrored.Outlined.OpenInNew, stringResource(R.string.open_in_new_tab)) { act { cairn.addTab(c.link, c.tab.spaceId, isPrivate = c.tab.isPrivate) } }
                if (!c.tab.isPrivate) SheetRow(Icons.Outlined.VisibilityOff, stringResource(R.string.open_in_private_tab)) { act { cairn.addTab(c.link, c.tab.spaceId, isPrivate = true) } }
                cairn.library.spaces.filter { it.id != c.tab.spaceId }.takeIf { !c.tab.isPrivate }?.forEach { s ->
                    SheetRow(Icons.Outlined.Workspaces, stringResource(R.string.open_in_space, s.name)) { act { cairn.addTab(c.link, s.id) } }
                }
                SheetRow(Icons.Outlined.ContentCopy, stringResource(R.string.copy_link)) { act { copy(context, c.link) } }
                SheetRow(Icons.Outlined.Share, stringResource(R.string.share_link)) { act { share(context, c.link) } }
            }
            if (c.image != null) {
                SheetRow(Icons.Outlined.Image, stringResource(R.string.open_image)) { act { cairn.addTab(c.image, c.tab.spaceId, isPrivate = c.tab.isPrivate) } }
                SheetRow(Icons.Outlined.ContentCopy, stringResource(R.string.copy_image_address)) { act { copy(context, c.image) } }
            }
        }
    }
}

@Composable
fun SheetRow(icon: ImageVector, label: String, onClick: () -> Unit) {
    val p = LocalPalette.current
    ListItem(
        headlineContent = { Text(label) },
        leadingContent = { Icon(icon, null, tint = p.secondaryInk) },
        colors = ListItemDefaults.colors(containerColor = p.surface, headlineColor = p.ink),
        modifier = Modifier.clickableRow(onClick),
    )
}

fun copy(context: Context, text: String) {
    (context.getSystemService(Context.CLIPBOARD_SERVICE) as ClipboardManager).setPrimaryClip(ClipData.newPlainText("Cairn", text))
}

fun share(context: Context, text: String) {
    val send = Intent(Intent.ACTION_SEND).apply { type = "text/plain"; putExtra(Intent.EXTRA_TEXT, text) }
    context.startActivity(Intent.createChooser(send, null).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
}
