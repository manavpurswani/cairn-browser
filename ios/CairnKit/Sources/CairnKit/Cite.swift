import Foundation

/*
 A page as a reference, in APA (7th) or MLA (9th) style: the Mac's src/shared/cite.ts.
 Built from what the page says about itself (Scripts/page-meta.js). Dates are read when
 they're ISO 8601, which is what article:published_time and JSON-LD give; anything else
 counts as no date (APA writes "n.d.").
 */

public struct PageMeta: Codable, Equatable, Sendable {
    public var title: String
    public var site: String
    public var url: String
    /// "Jane Doe" or "Jane Doe, John Roe"; empty when the page names nobody.
    public var author: String
    /// The date the page gives, as written; empty when none.
    public var published: String

    public init(title: String, site: String, url: String, author: String, published: String) {
        self.title = title; self.site = site; self.url = url; self.author = author; self.published = published
    }
}

public enum Cite {
    static let months = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"]
    static let mlaMonths = ["Jan.", "Feb.", "Mar.", "Apr.", "May", "June", "July", "Aug.", "Sept.", "Oct.", "Nov.", "Dec."]

    static let utc: Calendar = {
        var c = Calendar(identifier: .gregorian)
        c.timeZone = TimeZone(identifier: "UTC")!
        return c
    }()

    /// An ISO 8601 date the way JavaScript's Date reads it: a bare date is UTC midnight,
    /// a date and time without an offset is local time.
    static func parseDate(_ text: String) -> Date? {
        let t = text.jsTrimmed
        let pattern = #"^(\d{4})-(\d{2})-(\d{2})(?:T(\d{2}):(\d{2})(?::(\d{2})(?:\.(\d{1,9}))?)?(Z|[+-]\d{2}:\d{2})?)?$"#
        guard let re = try? NSRegularExpression(pattern: pattern),
              let m = re.firstMatch(in: t, range: NSRange(t.startIndex..., in: t)) else { return nil }
        func group(_ i: Int) -> String? { Range(m.range(at: i), in: t).map { String(t[$0]) } }
        var c = DateComponents()
        c.year = Int(group(1)!); c.month = Int(group(2)!); c.day = Int(group(3)!)
        c.hour = group(4).flatMap(Int.init) ?? 0
        c.minute = group(5).flatMap(Int.init) ?? 0
        c.second = group(6).flatMap(Int.init) ?? 0
        guard (1...12).contains(c.month!), (1...31).contains(c.day!), c.hour! <= 24, c.minute! <= 59, c.second! <= 59 else { return nil }
        var cal = Calendar(identifier: .gregorian)
        if group(4) == nil { cal.timeZone = utc.timeZone }
        else if let zone = group(8) {
            if zone == "Z" { cal.timeZone = utc.timeZone }
            else {
                let sign = zone.hasPrefix("-") ? -1 : 1
                let parts = zone.dropFirst().split(separator: ":").compactMap { Int($0) }
                guard let tz = TimeZone(secondsFromGMT: sign * (parts[0] * 3600 + parts[1] * 60)) else { return nil }
                cal.timeZone = tz
            }
        }
        guard let date = cal.date(from: c) else { return nil }
        // Reject dates the calendar rolled over (February 30th).
        let back = cal.dateComponents([.year, .month, .day], from: date)
        return back.year == c.year && back.month == c.month && back.day == c.day ? date : nil
    }

    static let groupWords = #"\b(contributors|staff|team|editors?|editorial|newsroom|press|inc|ltd|llc|university|institute|association|foundation|society|department|office|agency|organi[sz]ation|news)\b"#

    static func words(_ s: String) -> [String] { split(s, #"\s+"#) }

    /// A group, not a person ("BBC News Staff"): written as is.
    static func isGroup(_ name: String) -> Bool {
        name.matches(groupWords, caseInsensitive: true) || words(name).contains { w in
            w.matches("^[a-z]") && !w.matches("^(de|da|van|von|der|la|le|du|di|bin|al)$")
        }
    }

    static func names(_ author: String) -> [String] {
        let a = author.jsTrimmed
        if a.isEmpty || a.matches("^https?:", caseInsensitive: true) { return [] }
        if isGroup(author) { return [a] }
        return split(author, #"\s*(?:,|;|\band\b|&)\s*"#)
            .map(\.jsTrimmed)
            .filter { !$0.isEmpty && !$0.matches("^https?:", caseInsensitive: true) && words($0).count <= 5 }
    }

    /// "Jane Q. Doe" -> "Doe, J. Q."
    static func apaName(_ full: String) -> String {
        var parts = words(full)
        if parts.count == 1 || isGroup(full) { return full }
        let last = parts.removeLast()
        return "\(last), " + parts.map { "\($0.prefix(1).uppercased())." }.joined(separator: " ")
    }

    /// "Jane Doe" -> "Doe, Jane"
    static func mlaName(_ full: String) -> String {
        var parts = words(full)
        if parts.count == 1 || isGroup(full) { return full }
        let last = parts.removeLast()
        return "\(last), " + parts.joined(separator: " ")
    }

    static func end(_ s: String) -> String { s.matches("[.?!]$") ? s : "\(s)." }

    public static func apa(_ meta: PageMeta) -> String {
        let people = names(meta.author)
        let when = parseDate(meta.published).map { d in
            let c = utc.dateComponents([.year, .month, .day], from: d)
            return "(\(c.year!), \(months[c.month! - 1]) \(c.day!))"
        } ?? "(n.d.)"
        let title = end(meta.title.jsTrimmed.isEmpty ? meta.url : meta.title.jsTrimmed)
        let site = !meta.site.isEmpty && meta.site.lowercased() != people.joined(separator: ", ").lowercased() ? " \(end(meta.site))" : ""
        var who = ""
        if people.count == 1 { who = apaName(people[0]) }
        else if people.count == 2 { who = "\(apaName(people[0])), & \(apaName(people[1]))" }
        else if people.count > 2 { who = people.dropLast().map(apaName).joined(separator: ", ") + ", & " + apaName(people[people.count - 1]) }
        // No author: the title moves to the author's place.
        return who.isEmpty ? "\(title) \(when).\(site) \(meta.url)" : "\(end(who)) \(when). \(title)\(site) \(meta.url)"
    }

    public static func mla(_ meta: PageMeta, accessed: Date, calendar: Calendar = .current) -> String {
        let people = names(meta.author)
        var who = ""
        if people.count == 1 { who = "\(end(mlaName(people[0]))) " }
        else if people.count == 2 { who = "\(mlaName(people[0])), and \(people[1]). " }
        else if people.count > 2 { who = "\(mlaName(people[0])), et al. " }
        let title = "\"\(end(meta.title.jsTrimmed.isEmpty ? meta.url : meta.title.jsTrimmed))\""
        func day(_ d: Date, _ cal: Calendar) -> String {
            let c = cal.dateComponents([.year, .month, .day], from: d)
            return "\(c.day!) \(mlaMonths[c.month! - 1]) \(c.year!)"
        }
        var bare = meta.url
        if let r = bare.range(of: "^https?://", options: .regularExpression) { bare.removeSubrange(r) }
        let parts = [meta.site, parseDate(meta.published).map { day($0, utc) } ?? "", bare].filter { !$0.isEmpty }.joined(separator: ", ")
        return "\(who)\(title) \(parts). Accessed \(day(accessed, calendar))."
    }

    /// JavaScript's String.split with a regular expression (no capture groups).
    static func split(_ s: String, _ pattern: String) -> [String] {
        guard let re = try? NSRegularExpression(pattern: pattern) else { return [s] }
        var out: [String] = []
        var start = s.startIndex
        for m in re.matches(in: s, range: NSRange(s.startIndex..., in: s)) {
            guard let r = Range(m.range, in: s), !r.isEmpty || r.lowerBound != s.startIndex else { continue }
            out.append(String(s[start..<r.lowerBound]))
            start = r.upperBound
        }
        out.append(String(s[start...]))
        return out
    }
}
