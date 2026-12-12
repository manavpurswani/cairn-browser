package org.cairnbrowser.android

import android.content.ContentValues
import android.content.Context
import android.os.Build
import android.os.Environment
import android.provider.MediaStore
import android.webkit.MimeTypeMap
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import org.mozilla.geckoview.WebResponse
import java.io.File
import java.net.URLDecoder

/** Files a page hands over, saved to Downloads (Android 10 and later), or to Cairn's own Downloads folder before that. */
object Downloads {
    suspend fun save(context: Context, response: WebResponse): String? = withContext(Dispatchers.IO) {
        val body = response.body ?: return@withContext null
        val type = response.headers["Content-Type"]?.substringBefore(';')?.trim()?.ifEmpty { null } ?: "application/octet-stream"
        val name = fileName(response.headers["Content-Disposition"], response.uri, type)
        try {
            if (Build.VERSION.SDK_INT >= 29) {
                val values = ContentValues().apply {
                    put(MediaStore.Downloads.DISPLAY_NAME, name)
                    put(MediaStore.Downloads.MIME_TYPE, type)
                    put(MediaStore.Downloads.IS_PENDING, 1)
                }
                val resolver = context.contentResolver
                val item = resolver.insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI, values) ?: return@withContext null
                resolver.openOutputStream(item)?.use { out -> body.use { it.copyTo(out) } }
                resolver.update(item, ContentValues().apply { put(MediaStore.Downloads.IS_PENDING, 0) }, null, null)
            } else {
                val dir = context.getExternalFilesDir(Environment.DIRECTORY_DOWNLOADS) ?: return@withContext null
                File(dir, name).outputStream().use { out -> body.use { it.copyTo(out) } }
            }
            name
        } catch (_: Exception) {
            null
        }
    }

    /** The name the site gives, else the address's last part, never with a path in it. */
    fun fileName(disposition: String?, url: String, type: String): String {
        val fromHeader = disposition?.let { d ->
            Regex("filename\\*=UTF-8''([^;]+)", RegexOption.IGNORE_CASE).find(d)?.groupValues?.get(1)?.let { runCatching { URLDecoder.decode(it, "UTF-8") }.getOrNull() }
                ?: Regex("filename=\"?([^\";]+)\"?", RegexOption.IGNORE_CASE).find(d)?.groupValues?.get(1)
        }
        val fromUrl = url.substringBefore('?').substringBefore('#').substringAfterLast('/').let { runCatching { URLDecoder.decode(it, "UTF-8") }.getOrDefault(it) }
        var name = (fromHeader ?: fromUrl).replace(Regex("[/\\\\:*?\"<>|\\u0000-\\u001f]"), "_").trim().trimStart('.')
        if (name.isEmpty()) name = "download"
        if (!name.contains('.')) MimeTypeMap.getSingleton().getExtensionFromMimeType(type)?.let { name += ".$it" }
        return name.take(120)
    }
}
