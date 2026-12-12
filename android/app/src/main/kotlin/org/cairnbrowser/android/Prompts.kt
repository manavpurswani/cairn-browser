package org.cairnbrowser.android

import android.Manifest
import android.app.AlertDialog
import android.app.DatePickerDialog
import android.app.TimePickerDialog
import android.content.Context
import android.net.Uri
import android.text.InputType
import android.widget.EditText
import android.widget.LinearLayout
import org.cairnbrowser.core.WebAddress
import org.mozilla.geckoview.AllowOrDeny
import org.mozilla.geckoview.GeckoResult
import org.mozilla.geckoview.GeckoSession
import org.mozilla.geckoview.GeckoSession.PermissionDelegate
import org.mozilla.geckoview.GeckoSession.PermissionDelegate.ContentPermission
import org.mozilla.geckoview.GeckoSession.PromptDelegate
import org.mozilla.geckoview.GeckoSession.PromptDelegate.PromptResponse
import java.time.LocalDate
import java.time.LocalTime

/**
 * What pages ask of you: alerts, confirms, text, sign-ins, select menus, dates, colours and
 * files. Plain system dialogs, each saying which site is asking.
 */
class Prompts(private val cairn: Cairn) : PromptDelegate {
    private fun context(): Context? = cairn.activity

    private fun dialog(title: String?, message: String?): AlertDialog.Builder? {
        val c = context() ?: return null
        return AlertDialog.Builder(c).setTitle(title?.takeIf { it.isNotBlank() }).setMessage(message?.takeIf { it.isNotBlank() })
    }

    private fun site(session: GeckoSession): String =
        cairn.current?.takeIf { it.session === session }?.host?.removePrefix("www.") ?: ""

    override fun onAlertPrompt(session: GeckoSession, prompt: PromptDelegate.AlertPrompt): GeckoResult<PromptResponse> {
        val result = GeckoResult<PromptResponse>()
        val b = dialog(site(session), prompt.message) ?: return done(prompt.dismiss())
        b.setPositiveButton(android.R.string.ok) { _, _ -> result.complete(prompt.dismiss()) }
            .setOnCancelListener { result.complete(prompt.dismiss()) }.show()
        return result
    }

    override fun onButtonPrompt(session: GeckoSession, prompt: PromptDelegate.ButtonPrompt): GeckoResult<PromptResponse> {
        val result = GeckoResult<PromptResponse>()
        val b = dialog(site(session), prompt.message) ?: return done(prompt.dismiss())
        b.setPositiveButton(android.R.string.ok) { _, _ -> result.complete(prompt.confirm(PromptDelegate.ButtonPrompt.Type.POSITIVE)) }
            .setNegativeButton(android.R.string.cancel) { _, _ -> result.complete(prompt.confirm(PromptDelegate.ButtonPrompt.Type.NEGATIVE)) }
            .setOnCancelListener { result.complete(prompt.dismiss()) }.show()
        return result
    }

    override fun onTextPrompt(session: GeckoSession, prompt: PromptDelegate.TextPrompt): GeckoResult<PromptResponse> {
        val c = context() ?: return done(prompt.dismiss())
        val result = GeckoResult<PromptResponse>()
        val field = EditText(c).apply { setText(prompt.defaultValue ?: ""); setSingleLine() }
        AlertDialog.Builder(c).setTitle(site(session)).setMessage(prompt.message).setView(padded(c, field))
            .setPositiveButton(android.R.string.ok) { _, _ -> result.complete(prompt.confirm(field.text.toString())) }
            .setNegativeButton(android.R.string.cancel) { _, _ -> result.complete(prompt.dismiss()) }
            .setOnCancelListener { result.complete(prompt.dismiss()) }.show()
        return result
    }

    override fun onAuthPrompt(session: GeckoSession, prompt: PromptDelegate.AuthPrompt): GeckoResult<PromptResponse> {
        val c = context() ?: return done(prompt.dismiss())
        val result = GeckoResult<PromptResponse>()
        val onlyPassword = prompt.authOptions.flags and PromptDelegate.AuthPrompt.AuthOptions.Flags.ONLY_PASSWORD != 0
        val user = EditText(c).apply { hint = c.getString(R.string.username); setText(prompt.authOptions.username ?: ""); setSingleLine() }
        val pass = EditText(c).apply { hint = c.getString(R.string.password); inputType = InputType.TYPE_CLASS_TEXT or InputType.TYPE_TEXT_VARIATION_PASSWORD }
        val box = LinearLayout(c).apply { orientation = LinearLayout.VERTICAL; if (!onlyPassword) addView(user); addView(pass) }
        AlertDialog.Builder(c).setTitle(prompt.title ?: site(session)).setMessage(prompt.message).setView(padded(c, box))
            .setPositiveButton(R.string.sign_in) { _, _ ->
                result.complete(if (onlyPassword) prompt.confirm(pass.text.toString()) else prompt.confirm(user.text.toString(), pass.text.toString()))
            }
            .setNegativeButton(android.R.string.cancel) { _, _ -> result.complete(prompt.dismiss()) }
            .setOnCancelListener { result.complete(prompt.dismiss()) }.show()
        return result
    }

    override fun onChoicePrompt(session: GeckoSession, prompt: PromptDelegate.ChoicePrompt): GeckoResult<PromptResponse> {
        val c = context() ?: return done(prompt.dismiss())
        val result = GeckoResult<PromptResponse>()
        // Groups (<optgroup>) open up into their items.
        val flat = prompt.choices.flatMap { ch -> if (ch.items != null) ch.items!!.toList() else listOf(ch) }.filter { !it.separator }
        val labels = flat.map { it.label }.toTypedArray()
        val b = AlertDialog.Builder(c).setTitle(prompt.title?.takeIf { it.isNotBlank() })
        when (prompt.type) {
            PromptDelegate.ChoicePrompt.Type.MULTIPLE -> {
                val checked = flat.map { it.selected }.toBooleanArray()
                b.setMultiChoiceItems(labels, checked) { _, i, on -> checked[i] = on }
                    .setPositiveButton(android.R.string.ok) { _, _ -> result.complete(prompt.confirm(flat.filterIndexed { i, ch -> checked[i] && !ch.disabled }.map { it.id }.toTypedArray())) }
                    .setNegativeButton(android.R.string.cancel) { _, _ -> result.complete(prompt.dismiss()) }
            }
            else -> b.setSingleChoiceItems(labels, flat.indexOfFirst { it.selected }) { d, i ->
                if (!flat[i].disabled) {
                    result.complete(prompt.confirm(flat[i]))
                    d.dismiss()
                }
            }
        }
        b.setOnCancelListener { if (!prompt.isComplete) result.complete(prompt.dismiss()) }.show()
        return result
    }

    override fun onDateTimePrompt(session: GeckoSession, prompt: PromptDelegate.DateTimePrompt): GeckoResult<PromptResponse> {
        val c = context() ?: return done(prompt.dismiss())
        val result = GeckoResult<PromptResponse>()
        val type = prompt.type
        if (type == PromptDelegate.DateTimePrompt.Type.TIME) {
            val t = try { LocalTime.parse(prompt.defaultValue) } catch (_: Exception) { LocalTime.now() }
            TimePickerDialog(c, { _, h, m -> result.complete(prompt.confirm("%02d:%02d".format(h, m))) }, t.hour, t.minute, android.text.format.DateFormat.is24HourFormat(c))
                .apply { setOnCancelListener { result.complete(prompt.dismiss()) } }.show()
        } else {
            val d = try { LocalDate.parse(prompt.defaultValue?.take(10)) } catch (_: Exception) { LocalDate.now() }
            DatePickerDialog(c, { _, y, m, day ->
                val date = LocalDate.of(y, m + 1, day)
                result.complete(
                    prompt.confirm(
                        when (type) {
                            PromptDelegate.DateTimePrompt.Type.MONTH -> "%04d-%02d".format(date.year, date.monthValue)
                            PromptDelegate.DateTimePrompt.Type.WEEK -> "%04d-W%02d".format(date.get(java.time.temporal.IsoFields.WEEK_BASED_YEAR), date.get(java.time.temporal.IsoFields.WEEK_OF_WEEK_BASED_YEAR))
                            PromptDelegate.DateTimePrompt.Type.DATETIME_LOCAL -> "${date}T${prompt.defaultValue?.substringAfter('T', "12:00")?.take(5) ?: "12:00"}"
                            else -> date.toString()
                        },
                    ),
                )
            }, d.year, d.monthValue - 1, d.dayOfMonth).apply { setOnCancelListener { result.complete(prompt.dismiss()) } }.show()
        }
        return result
    }

    override fun onColorPrompt(session: GeckoSession, prompt: PromptDelegate.ColorPrompt): GeckoResult<PromptResponse> {
        val c = context() ?: return done(prompt.dismiss())
        val result = GeckoResult<PromptResponse>()
        val field = EditText(c).apply { setText(prompt.defaultValue ?: "#000000"); setSingleLine() }
        AlertDialog.Builder(c).setTitle(R.string.pick_colour).setView(padded(c, field))
            .setPositiveButton(android.R.string.ok) { _, _ ->
                val v = field.text.toString().trim()
                result.complete(if (Regex("^#[0-9a-fA-F]{6}$").matches(v)) prompt.confirm(v.lowercase()) else prompt.dismiss())
            }
            .setNegativeButton(android.R.string.cancel) { _, _ -> result.complete(prompt.dismiss()) }
            .setOnCancelListener { result.complete(prompt.dismiss()) }.show()
        return result
    }

    override fun onFilePrompt(session: GeckoSession, prompt: PromptDelegate.FilePrompt): GeckoResult<PromptResponse> {
        val a = cairn.activity ?: return done(prompt.dismiss())
        val result = GeckoResult<PromptResponse>()
        val multiple = prompt.type == PromptDelegate.FilePrompt.Type.MULTIPLE
        a.pickFiles(prompt.mimeTypes?.toList().orEmpty(), multiple) { uris: List<Uri> ->
            result.complete(
                when {
                    uris.isEmpty() -> prompt.dismiss()
                    multiple -> prompt.confirm(a, uris.toTypedArray())
                    else -> prompt.confirm(a, uris[0])
                },
            )
        }
        return result
    }

    override fun onPopupPrompt(session: GeckoSession, prompt: PromptDelegate.PopupPrompt): GeckoResult<PromptResponse> {
        // A pop-up the page opened without a tap: say so, and let you open it.
        val target = prompt.targetUri
        val b = dialog(site(session), cairn.app.getString(R.string.popup_blocked, WebAddress.parse(target ?: "")?.host ?: ""))
            ?: return done(prompt.confirm(AllowOrDeny.DENY))
        val result = GeckoResult<PromptResponse>()
        b.setPositiveButton(R.string.open) { _, _ -> result.complete(prompt.confirm(AllowOrDeny.ALLOW)) }
            .setNegativeButton(R.string.block) { _, _ -> result.complete(prompt.confirm(AllowOrDeny.DENY)) }
            .setOnCancelListener { result.complete(prompt.confirm(AllowOrDeny.DENY)) }.show()
        return result
    }

    override fun onBeforeUnloadPrompt(session: GeckoSession, prompt: PromptDelegate.BeforeUnloadPrompt): GeckoResult<PromptResponse> {
        val b = dialog(site(session), cairn.app.getString(R.string.leave_page)) ?: return done(prompt.confirm(AllowOrDeny.ALLOW))
        val result = GeckoResult<PromptResponse>()
        b.setPositiveButton(R.string.leave) { _, _ -> result.complete(prompt.confirm(AllowOrDeny.ALLOW)) }
            .setNegativeButton(R.string.stay) { _, _ -> result.complete(prompt.confirm(AllowOrDeny.DENY)) }
            .setOnCancelListener { result.complete(prompt.confirm(AllowOrDeny.DENY)) }.show()
        return result
    }

    override fun onRepostConfirmPrompt(session: GeckoSession, prompt: PromptDelegate.RepostConfirmPrompt): GeckoResult<PromptResponse> {
        val b = dialog(site(session), cairn.app.getString(R.string.resend_form)) ?: return done(prompt.confirm(AllowOrDeny.DENY))
        val result = GeckoResult<PromptResponse>()
        b.setPositiveButton(R.string.resend) { _, _ -> result.complete(prompt.confirm(AllowOrDeny.ALLOW)) }
            .setNegativeButton(android.R.string.cancel) { _, _ -> result.complete(prompt.confirm(AllowOrDeny.DENY)) }
            .setOnCancelListener { result.complete(prompt.confirm(AllowOrDeny.DENY)) }.show()
        return result
    }

    private fun padded(c: Context, v: android.view.View): android.view.View {
        val pad = (20 * c.resources.displayMetrics.density).toInt()
        return LinearLayout(c).apply { setPadding(pad, pad / 2, pad, 0); addView(v, LinearLayout.LayoutParams(-1, -2)) }
    }
}

/**
 * What pages ask permission for: location, camera and microphone, protected
 * video. Each asks you; nothing is allowed on its own. Autoplay with sound waits for a tap, and
 * sites can't send notifications.
 */
class Permissions(private val cairn: Cairn) : PermissionDelegate {
    override fun onContentPermissionRequest(session: GeckoSession, perm: ContentPermission): GeckoResult<Int> {
        val what = when (perm.permission) {
            PermissionDelegate.PERMISSION_GEOLOCATION -> R.string.perm_location
            PermissionDelegate.PERMISSION_MEDIA_KEY_SYSTEM_ACCESS -> R.string.perm_drm
            PermissionDelegate.PERMISSION_PERSISTENT_STORAGE -> R.string.perm_storage
            PermissionDelegate.PERMISSION_STORAGE_ACCESS -> R.string.perm_storage_access
            PermissionDelegate.PERMISSION_AUTOPLAY_INAUDIBLE -> return done(ContentPermission.VALUE_ALLOW)
            PermissionDelegate.PERMISSION_AUTOPLAY_AUDIBLE -> return done(ContentPermission.VALUE_DENY)
            else -> return done(ContentPermission.VALUE_DENY)
        }
        return ask(perm.uri, cairn.app.getString(what))
    }

    override fun onMediaPermissionRequest(
        session: GeckoSession,
        uri: String,
        video: Array<out PermissionDelegate.MediaSource>?,
        audio: Array<out PermissionDelegate.MediaSource>?,
        callback: PermissionDelegate.MediaCallback,
    ) {
        val cam = video?.firstOrNull { it.source == PermissionDelegate.MediaSource.SOURCE_CAMERA }
        val mic = audio?.firstOrNull { it.source == PermissionDelegate.MediaSource.SOURCE_MICROPHONE }
        if (cam == null && mic == null) return callback.reject()
        val what = cairn.app.getString(if (cam != null && mic != null) R.string.perm_cam_mic else if (cam != null) R.string.perm_camera else R.string.perm_microphone)
        ask(uri, what).accept { v -> if (v == ContentPermission.VALUE_ALLOW) callback.grant(cam, mic) else callback.reject() }
    }

    override fun onAndroidPermissionsRequest(session: GeckoSession, permissions: Array<out String>?, callback: PermissionDelegate.Callback) {
        val a = cairn.activity ?: return callback.reject()
        val wanted = permissions?.toList().orEmpty().filter { it != Manifest.permission.POST_NOTIFICATIONS || android.os.Build.VERSION.SDK_INT >= 33 }
        if (wanted.isEmpty()) return callback.grant()
        a.requestAndroidPermissions(wanted) { granted -> if (granted) callback.grant() else callback.reject() }
    }

    private fun ask(uri: String?, what: String): GeckoResult<Int> {
        val c = cairn.activity ?: return done(ContentPermission.VALUE_DENY)
        val result = GeckoResult<Int>()
        val host = WebAddress.parse(uri ?: "")?.host?.removePrefix("www.") ?: ""
        AlertDialog.Builder(c).setTitle(host).setMessage(cairn.app.getString(R.string.wants_to, what))
            .setPositiveButton(R.string.allow) { _, _ -> result.complete(ContentPermission.VALUE_ALLOW) }
            .setNegativeButton(R.string.dont_allow) { _, _ -> result.complete(ContentPermission.VALUE_DENY) }
            .setOnCancelListener { result.complete(ContentPermission.VALUE_DENY) }.show()
        return result
    }
}
