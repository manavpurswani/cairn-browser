package org.cairnbrowser.core

/**
 * Addresses a tab may show: web pages and a blank page. Never file:// (the phone has no
 * business showing its own files to a page), never javascript:, content: or intent:.
 */
fun isNavigable(url: String): Boolean {
    val u = WebAddress.parse(url) ?: return false
    if (u.scheme == "http" || u.scheme == "https") return u.host.isNotEmpty()
    return url.lowercase() == "about:blank"
}

/** Links a page may hand to another app (mail, phone, messages, maps, the Play Store) once you tap them. */
fun opensInAnotherApp(url: String): Boolean =
    WebAddress.parse(url)?.scheme in setOf("mailto", "tel", "sms", "smsto", "geo", "market")
