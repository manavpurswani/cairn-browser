package org.cairnbrowser.android

import android.content.Context
import android.content.Intent
import android.graphics.Bitmap
import androidx.compose.ui.test.ExperimentalTestApi
import androidx.compose.ui.test.hasTestTag
import androidx.compose.ui.test.hasText
import androidx.compose.ui.test.junit4.createEmptyComposeRule
import androidx.compose.ui.test.onFirst
import androidx.compose.ui.test.onAllNodesWithText
import androidx.compose.ui.test.onNodeWithTag
import androidx.compose.ui.test.performClick
import androidx.test.core.app.ActivityScenario
import androidx.test.ext.junit.runners.AndroidJUnit4
import androidx.test.platform.app.InstrumentationRegistry
import org.junit.After
import org.junit.Assume.assumeTrue
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import java.io.File

/**
 * The Play Store screenshots, from the store-screenshots workflow only (it passes
 * `-e cairn.screenshots true`). Real public pages, a demo library written by the desktop's code.
 * They land in the app's own files folder, where the workflow pulls them from.
 */
@OptIn(ExperimentalTestApi::class)
@RunWith(AndroidJUnit4::class)
class StoreScreenshots {
    @get:Rule val compose = createEmptyComposeRule()

    private val instrumentation get() = InstrumentationRegistry.getInstrumentation()
    private val context: Context get() = instrumentation.targetContext
    private val cairn: Cairn get() = (context.applicationContext as CairnApp).cairn
    private var scenario: ActivityScenario<MainActivity>? = null
    private val long = 45_000L

    @After fun stop() {
        scenario?.close()
    }

    @Test fun storeScreenshots() {
        assumeTrue("only for the store-screenshots workflow", InstrumentationRegistry.getArguments().getString("cairn.screenshots") == "true")
        val fixtures = instrumentation.context.assets
        val library = fixtures.open("library-store.json").bufferedReader().readText()
        val setup = fixtures.open("setup-classic.json").bufferedReader().readText()
        scenario = ActivityScenario.launch(
            Intent(context, MainActivity::class.java)
                .putExtra("cairn.reset", true)
                .putExtra("cairn.library", library)
                .putExtra("cairn.setup", setup),
        )

        compose.waitUntilAtLeastOneExists(hasText("Cairn"), long)
        pause(3)
        shot("1-spaces")

        compose.onAllNodesWithText("Cairn").onFirst().performClick()
        compose.waitUntil(long) { onMain { cairn.current?.let { it.title.contains("Cairn") && !it.loading } } == true }
        pause(8)
        shot("2-page")

        compose.onNodeWithTag("page-actions").performClick()
        compose.waitUntilAtLeastOneExists(hasTestTag("reader"), 10_000)
        pause(1)
        shot("3-menu")
        compose.onNodeWithTag("reader").performClick()
        compose.waitUntilAtLeastOneExists(hasTestTag("reader-title"), long)
        pause(3)
        shot("4-reader")
        instrumentation.sendKeyDownUpSync(android.view.KeyEvent.KEYCODE_BACK)

        compose.waitUntilAtLeastOneExists(hasTestTag("spaces"), long)
        compose.onNodeWithTag("spaces").performClick()
        compose.waitUntilAtLeastOneExists(hasText("School"), long)
        compose.onAllNodesWithText("School").onFirst().performClick()
        pause(2)
        shot("5-school")
    }

    private fun <T> onMain(read: () -> T): T {
        var value: Result<T>? = null
        instrumentation.runOnMainSync { value = runCatching(read) }
        return value!!.getOrThrow()
    }

    private fun pause(seconds: Int) {
        compose.waitForIdle()
        Thread.sleep(seconds * 1000L)
    }

    private fun shot(name: String) {
        val bitmap = instrumentation.uiAutomation.takeScreenshot() ?: error("no screenshot")
        val dir = File(context.getExternalFilesDir(null), "screenshots").apply { mkdirs() }
        File(dir, "$name.png").outputStream().use { bitmap.compress(Bitmap.CompressFormat.PNG, 100, it) }
    }
}
