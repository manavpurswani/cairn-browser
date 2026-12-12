package org.cairnbrowser.android

import android.content.Context
import android.net.Uri
import android.provider.DocumentsContract
import com.google.android.gms.auth.api.identity.AuthorizationRequest
import com.google.android.gms.auth.api.identity.AuthorizationResult
import com.google.android.gms.auth.api.identity.Identity
import com.google.android.gms.common.api.Scope
import com.google.android.gms.tasks.Task
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.suspendCancellableCoroutine
import kotlinx.coroutines.withContext
import org.json.JSONObject
import java.net.HttpURLConnection
import java.net.URL
import kotlin.coroutines.resume
import kotlin.coroutines.resumeWithException

/*
 Where the phone reads your computer's Setup and library from. The computer writes two files,
 setup.json and library.json; the phone only reads them, the same way the iPhone reads them
 from iCloud Drive.

 - Google Drive: the computer's "Sync through Google Drive" keeps them in Cairn's own hidden
   folder in your Drive (appDataFolder). Cairn can see nothing else in your Drive, and nothing
   else can see that folder. No Cairn server is involved.
 - A folder: any folder another app keeps in step with your computer (Syncthing, Nextcloud…),
   opened through Android's file picker.
 */

enum class Source { UNSET, DRIVE, FOLDER, PHONE }

data class SyncContents(val setup: String?, val library: String?)

class SyncProblem(message: String) : Exception(message)

const val SETUP_FILE = "setup.json"
const val LIBRARY_FILE = "library.json"

object Drive {
    /** Only Cairn's own hidden folder: not your files. */
    const val SCOPE = "https://www.googleapis.com/auth/drive.appdata"

    fun request(): AuthorizationRequest = AuthorizationRequest.builder().setRequestedScopes(listOf(Scope(SCOPE))).build()

    /** Asks Google for access. The result may need you to choose an account first (hasResolution). */
    suspend fun authorize(context: Context): AuthorizationResult = Identity.getAuthorizationClient(context).authorize(request()).await()

    fun result(context: Context, data: android.content.Intent?): AuthorizationResult =
        Identity.getAuthorizationClient(context).getAuthorizationResultFromIntent(data)

    suspend fun read(token: String): SyncContents = withContext(Dispatchers.IO) {
        val list = get("https://www.googleapis.com/drive/v3/files?spaces=appDataFolder&pageSize=100&fields=files(id,name,modifiedTime)&orderBy=modifiedTime%20desc", token)
        val files = JSONObject(list).optJSONArray("files") ?: throw SyncProblem("Google Drive answered strangely")
        fun idOf(name: String): String? = (0 until files.length()).map { files.getJSONObject(it) }.firstOrNull { it.optString("name") == name }?.optString("id")
        SyncContents(
            setup = idOf(SETUP_FILE)?.let { get("https://www.googleapis.com/drive/v3/files/$it?alt=media", token) },
            library = idOf(LIBRARY_FILE)?.let { get("https://www.googleapis.com/drive/v3/files/$it?alt=media", token) },
        )
    }

    private fun get(address: String, token: String): String {
        val c = URL(address).openConnection() as HttpURLConnection
        c.connectTimeout = 10_000
        c.readTimeout = 20_000
        c.setRequestProperty("Authorization", "Bearer $token")
        val code = c.responseCode
        if (code == 401 || code == 403) throw SyncProblem("Google Drive needs you to sign in again")
        if (code !in 200..299) throw SyncProblem("Google Drive is unavailable ($code)")
        return c.inputStream.bufferedReader().use { it.readText() }
    }
}

/** A folder from Android's file picker, holding setup.json and library.json (or a Cairn folder that does). */
object SyncFolder {
    fun read(context: Context, tree: Uri): SyncContents {
        val resolver = context.contentResolver
        fun children(docId: String): List<Triple<String, String, String>> {
            val uri = DocumentsContract.buildChildDocumentsUriUsingTree(tree, docId)
            val cols = arrayOf(DocumentsContract.Document.COLUMN_DOCUMENT_ID, DocumentsContract.Document.COLUMN_DISPLAY_NAME, DocumentsContract.Document.COLUMN_MIME_TYPE)
            return resolver.query(uri, cols, null, null, null)?.use { c ->
                buildList { while (c.moveToNext()) add(Triple(c.getString(0), c.getString(1) ?: "", c.getString(2) ?: "")) }
            } ?: throw SyncProblem("That folder can't be opened any more")
        }
        var here = children(DocumentsContract.getTreeDocumentId(tree))
        if (here.none { it.second == SETUP_FILE || it.second == LIBRARY_FILE }) {
            val cairn = here.firstOrNull { it.second == "Cairn" && it.third == DocumentsContract.Document.MIME_TYPE_DIR }
            if (cairn != null) here = children(cairn.first)
        }
        fun text(name: String): String? = here.firstOrNull { it.second == name }?.let { (id) ->
            resolver.openInputStream(DocumentsContract.buildDocumentUriUsingTree(tree, id))?.bufferedReader()?.use { it.readText() }
        }
        val contents = SyncContents(text(SETUP_FILE), text(LIBRARY_FILE))
        if (contents.setup == null && contents.library == null) throw SyncProblem("No Cairn files in that folder yet")
        return contents
    }
}

suspend fun <T> Task<T>.await(): T = suspendCancellableCoroutine { cont ->
    addOnSuccessListener { cont.resume(it) }
    addOnFailureListener { cont.resumeWithException(it) }
    addOnCanceledListener { cont.cancel() }
}
