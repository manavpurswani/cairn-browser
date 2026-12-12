import Foundation

/// Addresses a tab may show: web pages and a blank page. Never file:// (the phone has no
/// business showing its own files to a page) and never javascript:.
public func isNavigable(_ url: String) -> Bool {
    guard let u = URL(string: url), let scheme = u.scheme?.lowercased() else { return false }
    if scheme == "http" || scheme == "https" { return u.host() != nil }
    return url.lowercased() == "about:blank"
}

/// Links a page may hand to another app (Mail, Phone, Messages, Maps) once you tap them.
public func opensInAnotherApp(_ url: URL) -> Bool {
    ["mailto", "tel", "sms", "facetime", "facetime-audio", "maps"].contains(url.scheme?.lowercased() ?? "")
}
