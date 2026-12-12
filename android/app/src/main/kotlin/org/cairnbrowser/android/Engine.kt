package org.cairnbrowser.android

import android.content.Context
import android.util.Log
import org.json.JSONArray
import org.json.JSONObject
import org.mozilla.geckoview.ContentBlocking
import org.mozilla.geckoview.GeckoResult
import org.mozilla.geckoview.GeckoRuntime
import org.mozilla.geckoview.GeckoRuntimeSettings
import org.mozilla.geckoview.WebExtension

/**
 * The page engine: one GeckoRuntime for the whole app (Firefox's engine), with Cairn's built-in
 * extension for ad blocking and its page side. Firefox's own tracking protection stays on in
 * its standard mode, with each site's cookies kept to that site.
 */
class Engine(context: Context) {
    val runtime: GeckoRuntime = GeckoRuntime.create(
        context,
        GeckoRuntimeSettings.Builder()
            .contentBlocking(
                ContentBlocking.Settings.Builder()
                    .antiTracking(ContentBlocking.AntiTracking.DEFAULT)
                    .cookieBehavior(ContentBlocking.CookieBehavior.ACCEPT_FIRST_PARTY_AND_ISOLATE_OTHERS)
                    .cookieBehaviorPrivateMode(ContentBlocking.CookieBehavior.ACCEPT_FIRST_PARTY_AND_ISOLATE_OTHERS)
                    .build(),
            )
            .globalPrivacyControlEnabled(true)
            .automaticFontSizeAdjustment(true)
            .aboutConfigEnabled(false)
            .consoleOutput(BuildConfig.DEBUG)
            .remoteDebuggingEnabled(BuildConfig.DEBUG)
            .build(),
    )

    var extension: WebExtension? = null
        private set
    private var background: WebExtension.Port? = null
    private var config = JSONObject().put("type", "config").put("block", true).put("allow", JSONArray())
    private val waiting = mutableListOf<(WebExtension) -> Unit>()

    init {
        val controller = runtime.webExtensionController
        controller.ensureBuiltIn(EXTENSION_URL, EXTENSION_ID).accept({ ext ->
            if (ext == null) return@accept
            controller.setAllowedInPrivateBrowsing(ext, true).accept({ ready(it ?: ext) }, { ready(ext) })
        }, { e -> Log.e("Cairn", "The built-in extension didn't install", e) })
    }

    private fun ready(ext: WebExtension) {
        ext.setMessageDelegate(object : WebExtension.MessageDelegate {
            override fun onConnect(port: WebExtension.Port) {
                background = port
                port.setDelegate(object : WebExtension.PortDelegate {
                    override fun onPortMessage(message: Any, port: WebExtension.Port) {
                        if ((message as? JSONObject)?.optString("type") == "ready") port.postMessage(config)
                    }

                    override fun onDisconnect(port: WebExtension.Port) {
                        if (background === port) background = null
                    }
                })
                port.postMessage(config)
            }
        }, NATIVE_APP)
        extension = ext
        waiting.forEach { it(ext) }
        waiting.clear()
    }

    /** Runs once the extension is in (straight away when it already is). */
    fun whenReady(f: (WebExtension) -> Unit) {
        extension?.let(f) ?: waiting.add(f)
    }

    /** Blocking on or off, and the sites let through (site rules with "ads": false, and this phone's own). */
    fun setBlocking(block: Boolean, allow: Collection<String>) {
        config = JSONObject().put("type", "config").put("block", block).put("allow", JSONArray(allow.sorted()))
        background?.postMessage(config)
    }

    fun setDark(mode: Int) {
        runtime.settings.setPreferredColorScheme(mode)
    }

    companion object {
        const val EXTENSION_URL = "resource://android/assets/extension/"
        const val EXTENSION_ID = "builtin@cairnbrowser.com"
        const val NATIVE_APP = "cairn"
    }
}

/** GeckoResult from a value, for delegates that answer straight away. */
fun <T> done(value: T): GeckoResult<T> = GeckoResult.fromValue(value)
