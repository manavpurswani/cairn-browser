import Foundation

/*
 Turns Adblock Plus–style filter lists (EasyList, EasyPrivacy) into WebKit content rules,
 the only way an iPhone browser can block requests. WebKit's rules are simpler than the
 filter syntax, so only what converts faithfully is kept; anything else (scriptlets,
 extended selectors, redirects, rules WebKit can't express) is left out rather than
 guessed at, because one bad rule makes WebKit refuse the whole list.

 Network rules and hiding rules come out as two lists, compiled separately, so a hiding
 rule WebKit rejects can't take request blocking down with it.
 */

public struct ContentRules: Sendable {
    /// WebKit content-rule JSON for blocking requests.
    public var network: String
    /// WebKit content-rule JSON for hiding page elements.
    public var cosmetic: String
    public var networkCount: Int
    public var cosmeticCount: Int
}

public enum FilterList {
    /// WebKit compiles at most this many rules into one list.
    public static let maxRules = 150_000

    public static func convert(_ lists: [String]) -> ContentRules {
        var blocks: [[String: Any]] = []
        var exceptions: [[String: Any]] = []
        var generic: [String] = []
        var specific: [String: [String]] = [:] // selector → domains
        var exempted = Set<String>()

        for list in lists {
            for raw in list.split(whereSeparator: \.isNewline) {
                let line = raw.trimmingCharacters(in: .whitespaces)
                if line.isEmpty || line.hasPrefix("!") || line.hasPrefix("[") { continue }
                if let hiding = cosmetic(line) {
                    switch hiding {
                    case let .generic(sel): generic.append(sel)
                    case let .specific(sel, domains): specific[sel, default: []].append(contentsOf: domains)
                    case let .exception(sel): exempted.insert(sel)
                    }
                    continue
                }
                if line.contains("#") && (line.contains("##") || line.contains("#@#") || line.contains("#?#") || line.contains("#$#") || line.contains("#%#")) { continue }
                if let rule = network(line) {
                    if rule.exception { exceptions.append(rule.json) } else { blocks.append(rule.json) }
                }
            }
        }

        // Exceptions must follow the rules they lift: WebKit's ignore-previous-rules only looks back.
        let networkRules = Array((blocks + exceptions).prefix(maxRules))

        var cosmeticRules: [[String: Any]] = []
        // A selector some site lifts can't be lifted in WebKit's terms, so it isn't hidden anywhere.
        let kept = generic.filter { !exempted.contains($0) }
        for chunk in stride(from: 0, to: kept.count, by: 200) {
            let sel = kept[chunk..<min(chunk + 200, kept.count)].joined(separator: ", ")
            cosmeticRules.append(["trigger": ["url-filter": ".*"], "action": ["type": "css-display-none", "selector": sel]])
        }
        for (sel, domains) in specific.sorted(by: { $0.key < $1.key }) where !exempted.contains(sel) {
            cosmeticRules.append(["trigger": ["url-filter": ".*", "if-domain": Array(Set(domains)).sorted().map { "*\($0)" }], "action": ["type": "css-display-none", "selector": sel]])
        }
        cosmeticRules = Array(cosmeticRules.prefix(maxRules))

        return ContentRules(network: encode(networkRules), cosmetic: encode(cosmeticRules), networkCount: networkRules.count, cosmeticCount: cosmeticRules.count)
    }

    private static func encode(_ rules: [[String: Any]]) -> String {
        guard let data = try? JSONSerialization.data(withJSONObject: rules, options: [.sortedKeys, .withoutEscapingSlashes]) else { return "[]" }
        return String(decoding: data, as: UTF8.self)
    }

    /* ---------- Hiding rules ---------- */

    enum Hiding: Equatable {
        case generic(String)
        case specific(String, [String])
        case exception(String)
    }

    /// Pseudo-classes and syntax WebKit's CSS doesn't know, or that only ad blockers' own engines run.
    private static let unsupported = [":-abp-", ":has-text", ":contains", ":matches-css", ":xpath", ":upward", ":remove", ":style", ":min-text-length", ":watch-attr", ":matches-path", ":matches-attr", ":matches-prop", ":others", ":if", "[-ext-", ":nth-ancestor", ":matches-media", ":shadow"]

    static func cosmetic(_ line: String) -> Hiding? {
        let exception = line.range(of: "#@#")
        guard let sep = exception ?? line.range(of: "##") else { return nil }
        let domainPart = String(line[..<sep.lowerBound])
        let selector = String(line[sep.upperBound...]).trimmingCharacters(in: .whitespaces)
        guard validSelector(selector) else { return nil }
        if exception != nil { return .exception(selector) }
        if domainPart.isEmpty { return .generic(selector) }
        let domains = domainPart.split(separator: ",").map { String($0).trimmingCharacters(in: .whitespaces).lowercased() }
        // Rules for "every site but these" don't map to one WebKit rule; keep only the positive domains.
        let positive = domains.filter { !$0.hasPrefix("~") && isPlainDomain($0) }
        return positive.isEmpty ? nil : .specific(selector, positive)
    }

    static func validSelector(_ s: String) -> Bool {
        guard !s.isEmpty, s.allSatisfy(\.isASCII), !s.hasPrefix("+js("), !s.hasPrefix("^") else { return false }
        if unsupported.contains(where: { s.contains($0) }) { return false }
        // Balanced brackets and quotes, or WebKit rejects the whole list.
        var depth = (paren: 0, square: 0)
        var quote: Character?
        for c in s {
            if let q = quote { if c == q { quote = nil }; continue }
            switch c {
            case "\"", "'": quote = c
            case "(": depth.paren += 1
            case ")": depth.paren -= 1
            case "[": depth.square += 1
            case "]": depth.square -= 1
            case "{", "}", "\\": return false
            default: break
            }
            if depth.paren < 0 || depth.square < 0 { return false }
        }
        return quote == nil && depth == (0, 0)
    }

    static func isPlainDomain(_ d: String) -> Bool {
        !d.isEmpty && d.allSatisfy { $0.isASCII && ($0.isLetter || $0.isNumber || $0 == "." || $0 == "-") } && !d.hasPrefix(".") && !d.hasSuffix(".")
    }

    /* ---------- Request rules ---------- */

    struct NetworkRule {
        var exception: Bool
        var json: [String: Any]
    }

    private static let resourceTypes: [String: String] = [
        "script": "script", "image": "image", "stylesheet": "style-sheet", "font": "font", "media": "media",
        "xmlhttprequest": "fetch", "ping": "ping", "websocket": "websocket", "other": "other", "popup": "popup",
        "subdocument": "document",
    ]

    static func network(_ line: String) -> NetworkRule? {
        var text = line
        let exception = text.hasPrefix("@@")
        if exception { text.removeFirst(2) }

        var pattern = text
        var options: [String] = []
        if let dollar = text.lastIndex(of: "$"), !text.hasPrefix("/") || text[..<dollar].hasSuffix("/") {
            pattern = String(text[..<dollar])
            options = text[text.index(after: dollar)...].split(separator: ",").map { String($0).trimmingCharacters(in: .whitespaces) }
        }
        // Regular-expression rules use syntax WebKit doesn't have.
        if pattern.hasPrefix("/") && pattern.hasSuffix("/") && pattern.count > 1 { return nil }
        guard pattern.allSatisfy(\.isASCII), !pattern.contains(" ") else { return nil }

        var trigger: [String: Any] = [:]
        var types: [String] = []
        var frameOnly = false
        var ifDomains: [String] = []
        var unlessDomains: [String] = []
        for opt in options {
            let lower = opt.lowercased()
            if let t = resourceTypes[lower] {
                types.append(t)
                if lower == "subdocument" { frameOnly = true }
            } else if lower == "third-party" || lower == "3p" {
                trigger["load-type"] = ["third-party"]
            } else if lower == "~third-party" || lower == "first-party" || lower == "1p" {
                trigger["load-type"] = ["first-party"]
            } else if lower == "match-case" {
                trigger["url-filter-is-case-sensitive"] = true
            } else if lower.hasPrefix("domain=") {
                for d in lower.dropFirst("domain=".count).split(separator: "|").map(String.init) {
                    if d.hasPrefix("~") { if isPlainDomain(String(d.dropFirst())) { unlessDomains.append("*\(d.dropFirst())") } }
                    else if isPlainDomain(d) { ifDomains.append("*\(d)") }
                    else { return nil }
                }
            } else if lower == "important" || lower == "all" {
                continue
            } else {
                // redirect, csp, removeparam, document, elemhide, ~script and the rest: not expressible.
                return nil
            }
        }
        if !ifDomains.isEmpty { trigger["if-domain"] = ifDomains }
        else if !unlessDomains.isEmpty { trigger["unless-domain"] = unlessDomains }
        if !types.isEmpty { trigger["resource-type"] = Array(Set(types)).sorted() }
        if frameOnly && types == ["document"] { trigger["load-context"] = ["child-frame"] }

        guard let filter = urlFilter(pattern) else { return nil }
        trigger["url-filter"] = filter
        // A bare "everything" block would break every page; filter lists don't mean that.
        if !exception && (filter == ".*" || filter.isEmpty) && ifDomains.isEmpty { return nil }
        return NetworkRule(exception: exception, json: ["trigger": trigger, "action": ["type": exception ? "ignore-previous-rules" : "block"]])
    }

    /// The filter's address pattern as a WebKit url-filter (a small regular-expression dialect:
    /// no alternation, no counted repeats).
    static func urlFilter(_ pattern: String) -> String? {
        var p = Substring(pattern)
        var out = ""
        var domainAnchor = false
        if p.hasPrefix("||") {
            out = "^[a-z][a-z0-9.+-]*://([^/?#]*\\.)?"
            p = p.dropFirst(2)
            domainAnchor = true
        } else if p.hasPrefix("|") {
            out = "^"
            p = p.dropFirst()
        }
        var endAnchor = false
        if p.hasSuffix("|") {
            endAnchor = true
            p = p.dropLast()
        }
        if p.isEmpty { return domainAnchor ? nil : ".*" }

        var inHost = domainAnchor
        let chars = Array(p)
        for (i, c) in chars.enumerated() {
            switch c {
            case "*":
                out += ".*"
                inHost = false
            case "^":
                if i == chars.count - 1 {
                    // The end of a host is always followed by a port or a path in a full address.
                    if inHost { out += "[:/]" }
                    // Elsewhere a trailing separator may also be the end of the address, which
                    // WebKit can't say alongside a character class; leaving it out only widens the match.
                } else {
                    out += "[^a-zA-Z0-9_.%-]"
                }
                inHost = false
            case ".", "+", "?", "(", ")", "[", "]", "{", "}", "\\", "$", "|":
                out += "\\\(c)"
            case "/", ":", "=", "&", "#":
                out.append(c)
                inHost = false
            default:
                out.append(c)
            }
        }
        if endAnchor { out += "$" }
        if out.hasPrefix(".*") { out.removeFirst(2) }
        return out.isEmpty ? ".*" : out
    }
}
