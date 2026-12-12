package org.cairnbrowser.android

import android.app.Application
import android.content.Intent
import android.content.pm.PackageManager
import android.net.Uri
import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.activity.enableEdgeToEdge
import androidx.activity.result.IntentSenderRequest
import androidx.activity.result.contract.ActivityResultContracts
import androidx.core.content.ContextCompat
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.lifecycleScope
import androidx.lifecycle.repeatOnLifecycle
import kotlinx.coroutines.CompletableDeferred
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import org.cairnbrowser.android.ui.Root
import org.cairnbrowser.core.isNavigable

/** Holds the one Cairn for the app's main process (GeckoView's own processes never make one). */
class CairnApp : Application() {
    val cairn: Cairn by lazy { Cairn(this) }
}

class MainActivity : ComponentActivity() {
    private val cairn get() = (application as CairnApp).cairn

    private var filesPicked: ((List<Uri>) -> Unit)? = null
    private val pickOne = registerForActivityResult(ActivityResultContracts.OpenDocument()) { uri -> filesPicked?.invoke(listOfNotNull(uri)); filesPicked = null }
    private val pickMany = registerForActivityResult(ActivityResultContracts.OpenMultipleDocuments()) { uris -> filesPicked?.invoke(uris); filesPicked = null }

    private var permissionsAnswered: ((Boolean) -> Unit)? = null
    private val askPermissions = registerForActivityResult(ActivityResultContracts.RequestMultiplePermissions()) { r ->
        permissionsAnswered?.invoke(r.values.all { it }); permissionsAnswered = null
    }

    private var driveAnswered: CompletableDeferred<Intent?>? = null
    private val driveConsent = registerForActivityResult(ActivityResultContracts.StartIntentSenderForResult()) { r ->
        driveAnswered?.complete(if (r.resultCode == RESULT_OK) r.data else null)
    }

    private val pickFolder = registerForActivityResult(ActivityResultContracts.OpenDocumentTree()) { uri ->
        if (uri != null) lifecycleScope.launch { cairn.useFolder(uri) }
    }

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        enableEdgeToEdge()
        cairn.activity = this
        if (BuildConfig.TEST_HOOKS) debugSetup(intent)
        handle(intent)
        setContent { Root(cairn, this) }
        lifecycleScope.launch {
            repeatOnLifecycle(Lifecycle.State.STARTED) {
                cairn.foreground()
                // A space's timetable slot can start while you're looking.
                while (true) {
                    delay(30_000)
                    cairn.checkSchedule()
                }
            }
        }
    }

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        handle(intent)
    }

    override fun onDestroy() {
        if (cairn.activity === this) cairn.activity = null
        super.onDestroy()
    }

    /** Links from other apps (Cairn as your default browser), shared text and web searches. */
    private fun handle(intent: Intent?) {
        intent ?: return
        val text = when (intent.action) {
            Intent.ACTION_VIEW -> intent.dataString
            Intent.ACTION_SEND -> intent.getStringExtra(Intent.EXTRA_TEXT)
            Intent.ACTION_WEB_SEARCH, Intent.ACTION_SEARCH -> intent.getStringExtra("query")
            else -> null
        }?.trim()?.take(4000) ?: return
        if (cairn.source == Source.UNSET) cairn.startWithoutComputer()
        if (intent.action == Intent.ACTION_VIEW) {
            if (isNavigable(text)) cairn.addTab(text, routed = true)
        } else cairn.go(text)
    }

    fun pickFiles(types: List<String>, multiple: Boolean, done: (List<Uri>) -> Unit) {
        filesPicked = done
        val t = types.map { if (it.startsWith(".")) "*/*" else it }.ifEmpty { listOf("*/*") }.toTypedArray()
        if (multiple) pickMany.launch(t) else pickOne.launch(t)
    }

    fun requestAndroidPermissions(wanted: List<String>, done: (Boolean) -> Unit) {
        if (wanted.all { ContextCompat.checkSelfPermission(this, it) == PackageManager.PERMISSION_GRANTED }) return done(true)
        permissionsAnswered = done
        askPermissions.launch(wanted.toTypedArray())
    }

    fun chooseFolder() = pickFolder.launch(null)

    /** Google's account and consent screen for Cairn's hidden Drive folder; then reads from it. */
    fun connectDrive() {
        lifecycleScope.launch {
            try {
                var auth = Drive.authorize(this@MainActivity)
                if (auth.hasResolution()) {
                    val wait = CompletableDeferred<Intent?>()
                    driveAnswered = wait
                    driveConsent.launch(IntentSenderRequest.Builder(auth.pendingIntent!!.intentSender).build())
                    val data = wait.await() ?: return@launch
                    auth = Drive.result(this@MainActivity, data)
                }
                if (auth.accessToken != null) cairn.useDrive()
            } catch (_: Exception) {
                cairn.show(getString(R.string.drive_unavailable))
            }
        }
    }

    /** Debug and test builds only (BuildConfig.TEST_HOOKS): UI tests start from a known state, with the computer's files given in the intent. */
    private fun debugSetup(intent: Intent?) {
        intent ?: return
        if (intent.getBooleanExtra("cairn.reset", false)) cairn.resetForTests()
        val setup = intent.getStringExtra("cairn.setup")
        val library = intent.getStringExtra("cairn.library")
        if (setup != null || library != null) cairn.loadForTests(setup, library)
        if (intent.getBooleanExtra("cairn.phoneOnly", false)) cairn.startWithoutComputer()
    }
}
