import Foundation

/*
 The part of a Setup (iCloud Drive/Cairn/setup.json) the phone uses: theme, search and
 whether to block ads. Read like the Mac's readSetup in src/shared/setup.ts: a bad field
 takes the base preset's value, the rest of the file still counts.
 */

public let setupVersion = 1

public enum ThemeMode: String, Sendable, CaseIterable {
    case system, light, dark
}

public enum SearchEngine: String, Sendable, CaseIterable {
    case duckduckgo, startpage, brave, google, kagi, ecosia, custom

    /// The engine's address, with %s where the query goes.
    var template: String {
        switch self {
        case .duckduckgo, .custom: "https://duckduckgo.com/?q=%s"
        case .startpage: "https://www.startpage.com/do/search?q=%s"
        case .brave: "https://search.brave.com/search?q=%s"
        case .google: "https://www.google.com/search?q=%s"
        case .kagi: "https://kagi.com/search?q=%s"
        case .ecosia: "https://www.ecosia.org/search?q=%s"
        }
    }
}

public struct Search: Equatable, Sendable {
    public var engine: SearchEngine
    /// Only for `.custom`: an https:// address containing %s.
    public var customURL: String?

    public init(engine: SearchEngine, customURL: String? = nil) {
        self.engine = engine
        self.customURL = customURL
    }

    public func url(for query: String) -> String {
        let template = engine == .custom ? (customURL ?? engine.template) : engine.template
        guard let r = template.range(of: "%s") else { return template }
        return template.replacingCharacters(in: r, with: encodeURIComponent(query))
    }
}

public struct Setup: Equatable, Sendable {
    public var name: String
    public var basedOn: String
    public var themeMode: ThemeMode
    /// "#rrggbb", lower case.
    public var accent: String
    public var search: Search
    public var blockAds: Bool
    /// Host patterns from site rules with "ads": false: sites the blocker lets through.
    public var allowAds: [String] = []

    public static let presetIDs = ["classic", "minimal", "student", "developer", "keyboard"]

    public static func preset(_ id: String) -> Setup {
        switch id {
        case "minimal": Setup(name: "Minimal", basedOn: id, themeMode: .system, accent: "#3c3a36", search: Search(engine: .duckduckgo), blockAds: true)
        case "student": Setup(name: "Student", basedOn: id, themeMode: .system, accent: "#2f6fdf", search: Search(engine: .duckduckgo), blockAds: true)
        case "developer": Setup(name: "Developer", basedOn: id, themeMode: .dark, accent: "#3aa676", search: Search(engine: .duckduckgo), blockAds: true)
        case "keyboard": Setup(name: "Keyboard-only", basedOn: id, themeMode: .system, accent: "#8a5cf6", search: Search(engine: .duckduckgo), blockAds: true)
        default: Setup(name: "Classic", basedOn: "classic", themeMode: .system, accent: "#d4573b", search: Search(engine: .duckduckgo), blockAds: true)
        }
    }

    public static let classic = preset("classic")

    /// Never fails: anything that isn't a Setup reads as the Classic preset.
    public static func read(_ data: Data) -> Setup {
        read(JSON.parse(data) ?? .null)
    }

    public static func read(_ raw: JSON) -> Setup {
        guard raw.object != nil else { return classic }
        // Setup files from Cairn 0.1 previews called Classic "arc-like".
        let rawBase = raw["basedOn"]?.string == "arc-like" ? "classic" : raw["basedOn"]?.string
        let basedOn = rawBase.flatMap { presetIDs.contains($0) ? $0 : nil } ?? "classic"
        let base = preset(basedOn)
        var out = base
        if let name = raw["name"]?.string?.jsTrimmed, !name.isEmpty, name != "Arc-like" { out.name = name.jsPrefix(60) }
        if let mode = raw[path: "theme.mode"]?.string.flatMap(ThemeMode.init(rawValue:)) { out.themeMode = mode }
        if let accent = raw[path: "theme.accent"]?.string, accent.matches("^#[0-9a-f]{6}$", caseInsensitive: true) { out.accent = accent.lowercased() }
        if let engine = raw[path: "search.engine"]?.string.flatMap(SearchEngine.init(rawValue:)) { out.search = Search(engine: engine) }
        if out.search.engine == .custom {
            if let custom = raw[path: "search.customUrl"]?.string, custom.matches(#"^https://[^\s]+%s"#) { out.search.customURL = custom }
            else { out.search = base.search }
        }
        if let block = raw[path: "behavior.blockAds"]?.bool { out.blockAds = block }
        // Site rules: the phone only uses "ads": false. A rule needs a valid host and something
        // to do, as on the Mac; one whose CSS was refused still counts for its other parts.
        for site in (raw["sites"]?.array ?? []).prefix(200) {
            guard site["ads"]?.bool == false, let m = site["match"]?.string?.jsTrimmed.lowercased(),
                  m.matches(#"^(\*\.)?[a-z0-9-]+(\.[a-z0-9-]+)*$"#, caseInsensitive: true) else { continue }
            out.allowAds.append(m)
        }
        return out
    }
}

extension Setup {
    /// Whether ads are let through on this host (the Mac's ruleMatches).
    public func allowsAds(host: String) -> Bool {
        let h = host.lowercased()
        return allowAds.contains { m in
            m.hasPrefix("*.") ? h.hasSuffix(String(m.dropFirst())) : (h == m || h.hasSuffix(".\(m)"))
        }
    }
}

/// Turns what someone typed into an address: a full URL, a bare domain ("github.com/x",
/// "localhost:3000"), or otherwise a search. The Mac's resolveInput, to the character.
public func resolveInput(_ input: String, search: Search) -> String {
    let text = input.jsTrimmed
    if text.isEmpty { return "" }
    if text.matches(#"^(https?|file)://"#, caseInsensitive: true) { return text }
    if text.matches("^about:blank$", caseInsensitive: true) { return text }
    if !text.matches(#"\s"#) {
        if text.matches(#"^localhost(:[0-9]+)?(/.*)?$"#, caseInsensitive: true) || text.matches(#"^[0-9]{1,3}(\.[0-9]{1,3}){3}(:[0-9]+)?(/.*)?$"#) { return "http://\(text)" }
        if text.matches(#"^[a-z0-9-]+(\.[a-z0-9-]+)*\.[a-z]{2,}(:[0-9]+)?(/.*)?$"#, caseInsensitive: true) { return "https://\(text)" }
    }
    return search.url(for: text)
}

/// JavaScript's encodeURIComponent: everything but A–Z a–z 0–9 - _ . ! ~ * ' ( ) is escaped as UTF-8.
public func encodeURIComponent(_ s: String) -> String {
    var allowed = CharacterSet()
    allowed.insert(charactersIn: "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_.!~*'()")
    return s.addingPercentEncoding(withAllowedCharacters: allowed) ?? s
}
