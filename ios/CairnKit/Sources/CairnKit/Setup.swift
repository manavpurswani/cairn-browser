import Foundation

/*
 The part of a Setup (iCloud Drive/Cairn/setup.json) the phone uses: theme, search, site
 rules, blocking, history and archiving. Read like the Mac's readSetup in src/shared/setup.ts: a bad field
 takes the base preset's value, the rest of the file still counts.
 */

public let setupVersion = 1

public enum ThemeMode: String, Sendable, CaseIterable {
    case system, light, dark
}

public enum Radius: String, Sendable, CaseIterable { case square, soft, round }
public enum Density: String, Sendable, CaseIterable { case comfortable, compact, large }
public enum ThemeFont: String, Sendable, CaseIterable { case system, rounded, mono }
public enum Contrast: String, Sendable, CaseIterable { case normal, high }

/// A per-site tweak from the Mac: CSS, zoom, or letting ads through.
public struct SiteRule: Equatable, Sendable {
    /// "youtube.com" matches it and its subdomains; "*.example.com" only subdomains.
    public var match: String
    public var css: String?
    /// 0.5 to 3, rounded to hundredths.
    public var zoom: Double?
    /// false lets this site show ads.
    public var ads: Bool?

    public init(match: String, css: String? = nil, zoom: Double? = nil, ads: Bool? = nil) {
        self.match = match; self.css = css; self.zoom = zoom; self.ads = ads
    }

    /// Does this rule apply to a page on this host? (The Mac's ruleMatches.)
    public func matches(host: String) -> Bool {
        let h = host.lowercased()
        return match.hasPrefix("*.") ? h.hasSuffix(String(match.dropFirst())) : (h == match || h.hasSuffix(".\(match)"))
    }

    /// Anything in CSS that makes a request. Any backslash counts (escapes can spell url( in pieces).
    static let loadsSomething = #"url\s*\(|@import|image-set\s*\(|-webkit-image-set\s*\(|src\s*\(|\\"#

    /// The Mac's readSiteRule plus its refusal of CSS that loads something.
    static func read(_ raw: JSON) -> SiteRule? {
        guard raw.object != nil, let m = raw["match"]?.string?.jsTrimmed.lowercased(),
              m.matches(#"^(\*\.)?[a-z0-9-]+(\.[a-z0-9-]+)*$"#, caseInsensitive: true) else { return nil }
        var rule = SiteRule(match: m)
        if let css = raw["css"]?.string, !css.jsTrimmed.isEmpty { rule.css = css.jsPrefix(20_000) }
        if let z = raw["zoom"]?.number, z >= 0.5, z <= 3 { rule.zoom = (z * 100).rounded() / 100 }
        if raw["ads"]?.bool == false { rule.ads = false }
        if let css = rule.css, css.matches(loadsSomething, caseInsensitive: true) { rule.css = nil }
        return rule.css != nil || rule.zoom != nil || rule.ads == false ? rule : nil
    }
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
    public var radius: Radius = .soft
    public var density: Density = .comfortable
    public var font: ThemeFont = .system
    public var contrast: Contrast = .normal
    public var sites: [SiteRule] = []
    /// Hours before an untouched tab is archived; 0 never.
    public var archiveAfterHours: Int = 12
    public var history = true
    public var searchSuggestions = false

    /// Host patterns from site rules with "ads": false: sites the blocker lets through.
    public var allowAds: [String] { sites.filter { $0.ads == false }.map(\.match) }

    public static let presetIDs = ["classic", "minimal", "student", "developer", "keyboard"]

    public static func preset(_ id: String) -> Setup {
        let ddg = Search(engine: .duckduckgo)
        var s: Setup
        switch id {
        case "minimal":
            s = Setup(name: "Minimal", basedOn: id, themeMode: .system, accent: "#3c3a36", search: ddg, blockAds: true)
            s.radius = .square; s.density = .compact; s.archiveAfterHours = 24
        case "student":
            s = Setup(name: "Student", basedOn: id, themeMode: .system, accent: "#2f6fdf", search: ddg, blockAds: true)
            s.radius = .round; s.font = .rounded; s.archiveAfterHours = 168
        case "developer":
            s = Setup(name: "Developer", basedOn: id, themeMode: .dark, accent: "#3aa676", search: ddg, blockAds: true)
            s.radius = .square; s.density = .compact; s.font = .mono; s.archiveAfterHours = 24
        case "keyboard":
            s = Setup(name: "Keyboard-only", basedOn: id, themeMode: .system, accent: "#8a5cf6", search: ddg, blockAds: true)
            s.density = .compact
        default:
            s = Setup(name: "Classic", basedOn: "classic", themeMode: .system, accent: "#d4573b", search: ddg, blockAds: true)
        }
        return s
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
        if let v = raw[path: "theme.radius"]?.string.flatMap(Radius.init(rawValue:)) { out.radius = v }
        if let v = raw[path: "theme.density"]?.string.flatMap(Density.init(rawValue:)) { out.density = v }
        if let v = raw[path: "theme.font"]?.string.flatMap(ThemeFont.init(rawValue:)) { out.font = v }
        if let v = raw[path: "theme.contrast"]?.string.flatMap(Contrast.init(rawValue:)) { out.contrast = v }
        if let h = raw[path: "behavior.archiveAfterHours"]?.number, [0.0, 6, 12, 24, 168].contains(h) { out.archiveAfterHours = Int(h) }
        if let v = raw[path: "behavior.history"]?.bool { out.history = v }
        if let v = raw[path: "behavior.searchSuggestions"]?.bool { out.searchSuggestions = v }
        // A rule needs a valid host and something to do, as on the Mac; one whose CSS was
        // refused still counts for its other parts.
        if let sites = raw["sites"]?.array { out.sites = sites.prefix(200).compactMap(SiteRule.read) }
        return out
    }
}

extension Setup {
    /// Whether ads are let through on this host (the Mac's ruleMatches).
    public func allowsAds(host: String) -> Bool {
        sites.contains { $0.ads == false && $0.matches(host: host) }
    }

    /// The rules for a page on this host, in file order.
    public func rules(host: String) -> [SiteRule] { sites.filter { $0.matches(host: host) } }

    /// The zoom a page opens at: the first matching rule with a zoom, else the space's text size.
    public func zoom(host: String, space: Space?) -> Double {
        rules(host: host).first { $0.zoom != nil }?.zoom ?? space?.textSize ?? 1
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
        if text.matches(#"^([a-z0-9-]+\.)*(localhost|[a-z0-9-]+\.(local|lan|internal|test|home\.arpa))(:[0-9]+)?(/.*)?$"#, caseInsensitive: true) || text.matches(#"^[0-9]{1,3}(\.[0-9]{1,3}){3}(:[0-9]+)?(/.*)?$"#) { return "http://\(text)" }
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
