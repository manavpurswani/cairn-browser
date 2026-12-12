package org.cairnbrowser.android

import android.content.ClipboardManager
import android.content.Context
import android.content.Intent
import androidx.compose.ui.semantics.SemanticsProperties
import androidx.compose.ui.test.ExperimentalTestApi
import androidx.compose.ui.test.SemanticsMatcher
import androidx.compose.ui.test.hasTestTag
import androidx.compose.ui.test.hasText
import androidx.compose.ui.test.junit4.createEmptyComposeRule
import androidx.compose.ui.test.onNodeWithContentDescription
import androidx.compose.ui.test.onNodeWithTag
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performImeAction
import androidx.compose.ui.test.performTextInput
import androidx.test.core.app.ActivityScenario
import androidx.test.ext.junit.runners.AndroidJUnit4
import androidx.test.platform.app.InstrumentationRegistry
import org.junit.After
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import java.io.File
import java.net.ServerSocket
import kotlin.concurrent.thread

/**
 * The app in an emulator (CI only): pages from a tiny server inside the test, read by GeckoView.
 * Each test starts from nothing: no computer, no tabs, no history.
 */
@OptIn(ExperimentalTestApi::class)
@RunWith(AndroidJUnit4::class)
class CairnTest {
    @get:Rule val compose = createEmptyComposeRule()

    private lateinit var server: PageServer
    private var scenario: ActivityScenario<MainActivity>? = null
    private val context: Context get() = InstrumentationRegistry.getInstrumentation().targetContext
    private val long = 45_000L
    private val cairn: Cairn get() = (context.applicationContext as CairnApp).cairn

    /** Reads the app's state on the main thread, where GeckoView insists on being asked. */
    private fun <T> onMain(read: () -> T): T {
        var value: Result<T>? = null
        InstrumentationRegistry.getInstrumentation().runOnMainSync { value = runCatching(read) }
        return value!!.getOrThrow()
    }

    @Before fun start() {
        server = PageServer()
    }

    @After fun stop() {
        scenario?.close()
        server.close()
    }

    private fun launch(extras: Intent.() -> Unit = { putExtra("cairn.phoneOnly", true) }) {
        val intent = Intent(context, MainActivity::class.java).putExtra("cairn.reset", true).apply(extras)
        scenario = ActivityScenario.launch(intent)
    }

    private fun goTo(path: String) {
        compose.waitUntilAtLeastOneExists(hasTestTag("address"), long)
        compose.onNodeWithTag("address").performTextInput("${server.base}$path")
        compose.onNodeWithTag("address").performImeAction()
        compose.waitUntilAtLeastOneExists(hasTestTag("address-shown") and hasText("127.0.0.1"), long)
        // The page's own title arrives once it has loaded.
        compose.waitUntil(long) { onMain { cairn.current?.title } == "Trail Notes" }
    }

    private fun menu(tag: String) {
        compose.onNodeWithTag("page-actions").performClick()
        compose.waitUntilAtLeastOneExists(hasTestTag(tag), 10_000)
        compose.onNodeWithTag(tag).performClick()
    }

    @Test fun startsWithoutAComputer() {
        launch { }
        compose.waitUntilAtLeastOneExists(hasTestTag("welcome-phone"), long)
        compose.onNodeWithTag("welcome-phone").performClick()
        compose.waitUntilAtLeastOneExists(hasText("Personal"), long)
        compose.onNodeWithText("Type an address", substring = true).assertExists()
    }

    @Test fun opensAPageAndKeepsItAsATab() {
        launch()
        goTo("/article")
        compose.onNodeWithTag("spaces").performClick()
        compose.waitUntilAtLeastOneExists(hasText("1 tab on this phone"), long)
        compose.onNodeWithText("Trail Notes").assertExists()
    }

    @Test fun readerShowsTheArticle() {
        launch()
        goTo("/article")
        menu("reader")
        compose.waitUntilAtLeastOneExists(hasTestTag("reader-title") and hasText("How cairns are built", substring = true), long)
    }

    @Test fun citationIsCopied() {
        launch()
        goTo("/article")
        menu("cite")
        compose.waitUntilAtLeastOneExists(hasText("APA"), 10_000)
        compose.onNodeWithText("APA").performClick()
        compose.waitUntilAtLeastOneExists(hasText("APA citation copied"), long)
        var clip = ""
        InstrumentationRegistry.getInstrumentation().runOnMainSync {
            clip = (context.getSystemService(Context.CLIPBOARD_SERVICE) as ClipboardManager).primaryClip?.getItemAt(0)?.text?.toString() ?: ""
        }
        assertTrue(clip, clip.startsWith("Doe, J. Q. (2024, March 5). How cairns are built."))
    }

    @Test fun findAndTextSize() {
        launch()
        goTo("/article")
        menu("bigger-text")
        compose.onNodeWithTag("text-size").assertExists()
        compose.waitUntilAtLeastOneExists(hasTestTag("text-size") and hasText("110%"), 10_000)
        compose.onNodeWithTag("find").performClick()
        compose.waitUntilAtLeastOneExists(hasTestTag("find-field"), 10_000)
        compose.onNodeWithTag("find-field").performTextInput("cairn")
        compose.waitUntilAtLeastOneExists(hasTestTag("find-count") and hasText("1/", substring = true), long)
    }

    @Test fun privateTabsKeepToThemselves() {
        launch()
        compose.waitUntilAtLeastOneExists(hasTestTag("private-toggle"), long)
        compose.onNodeWithTag("private-toggle").performClick()
        goTo("/article")
        compose.onNodeWithContentDescription("Private tab").performClick()
        compose.waitUntilAtLeastOneExists(hasText("Private tabs"), long)
        compose.onNodeWithText("tab on this phone", substring = true).assertDoesNotExist()
        assertTrue(onMain { cairn.history.visits.isEmpty() })
    }

    @Test fun visitedPagesAreSuggested() {
        launch()
        goTo("/article")
        compose.onNodeWithTag("spaces").performClick()
        compose.waitUntilAtLeastOneExists(hasTestTag("address"), long)
        compose.onNodeWithTag("address").performTextInput("trail")
        compose.waitUntilAtLeastOneExists(hasTestTag("suggestions"), long)
        compose.onNode(hasTestTag("suggestions")).assertExists()
    }

    @Test fun readsTheComputersSpacesAndRoutes() {
        val fixtures = InstrumentationRegistry.getInstrumentation().context.assets
        val library = fixtures.open("library.json").bufferedReader().readText()
        launch { putExtra("cairn.library", library) }
        compose.waitUntilAtLeastOneExists(hasText("School"), long)
        compose.onNodeWithText("Personal").assertExists()
        // A site the School space claims opens there, whichever space you typed it in.
        onMain { cairn.go("https://canvas.school.example/courses/1") }
        compose.waitUntil(long) { onMain { cairn.currentSpace.id } == "space_school" }
    }
}

/** Serves the test pages on 127.0.0.1, inside the test. */
class PageServer : AutoCloseable {
    private val socket = ServerSocket(0, 50, java.net.InetAddress.getByName("127.0.0.1"))
    val base = "http://127.0.0.1:${socket.localPort}"

    private val article = """<!doctype html><html><head><meta charset="utf-8"><title>Trail Notes</title>
<meta name="viewport" content="width=device-width">
<meta name="author" content="Jane Q. Doe"><meta property="og:site_name" content="Trail Notes">
<meta property="og:title" content="How cairns are built"><meta property="article:published_time" content="2024-03-05T10:00:00Z">
</head><body><header>Trail Notes</header><article><h1>How cairns are built</h1>
${"<p>A cairn is a pile of stones that marks a trail. Walkers add a stone as they pass, so a cairn grows with the path it marks, and the heaviest stones sit at the base where they hold the rest.</p>".repeat(8)}
</article></body></html>"""

    init {
        thread(isDaemon = true) {
            while (!socket.isClosed) {
                val client = try { socket.accept() } catch (_: Exception) { break }
                thread(isDaemon = true) {
                    client.use { c ->
                        val line = c.getInputStream().bufferedReader().readLine() ?: return@use
                        val body = if (line.contains(" /article")) article else "<!doctype html><title>Trail Notes</title><p>Other</p>"
                        val bytes = body.toByteArray()
                        c.getOutputStream().write("HTTP/1.1 200 OK\r\nContent-Type: text/html; charset=utf-8\r\nContent-Length: ${bytes.size}\r\nConnection: close\r\n\r\n".toByteArray() + bytes)
                    }
                }
            }
        }
    }

    override fun close() = socket.close()
}
