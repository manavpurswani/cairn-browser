import CryptoKit
import Foundation

/*
 The library your Mac writes to iCloud Drive/Cairn/library.json: spaces, pinned tabs,
 folders, favorites and accounts. Read the way the Mac reads it (readLibrary in
 src/shared/library.ts), so both sides agree on what survives a damaged or older file.
 Version 1 of the phone app only reads this file; it never writes it.
 */

public let libraryVersion = 1

public struct LibraryTab: Equatable, Hashable, Sendable, Identifiable {
    public var id: String
    public var url: String
    public var title: String
    /// The name you gave a pinned tab on the Mac, shown instead of the page title.
    public var rename: String?
    public var favicon: String?

    public init(id: String, url: String, title: String, rename: String? = nil, favicon: String? = nil) {
        self.id = id
        self.url = url
        self.title = title
        self.rename = rename
        self.favicon = favicon
    }

    /// What a row shows: your name for it, else the page title, else the site.
    public var label: String {
        if let rename, !rename.isEmpty { return rename }
        if !title.isEmpty { return title }
        return URL(string: url)?.host() ?? url
    }
}

public struct Folder: Equatable, Hashable, Sendable, Identifiable {
    public var id: String
    public var name: String
    public var children: [String]
    public var open: Bool
}

public enum Item: Equatable, Hashable, Sendable {
    case tab(LibraryTab)
    case folder(Folder)

    public var id: String {
        switch self {
        case let .tab(t): t.id
        case let .folder(f): f.id
        }
    }
}

public struct Space: Equatable, Hashable, Sendable, Identifiable {
    public var id: String
    public var name: String
    /// One emoji, or empty for the first letter of the name.
    public var icon: String
    /// "#rrggbb"
    public var tint: String
    public var pinned: [String]
    /// The account this space browses as; nil means the main one.
    public var account: String?
    /// Page zoom for the space (1 = 100%), when the Mac set one.
    public var textSize: Double?
    /// Sites that always open in this space: "docs.google.com", "canvas.school.edu/courses".
    public var routes: [String] = []
    /// When this space comes forward on its own.
    public var schedule: [ScheduleSlot] = []

    public init(id: String, name: String, icon: String = "", tint: String = spaceTints[0], pinned: [String] = [], account: String? = nil, textSize: Double? = nil) {
        self.id = id
        self.name = name
        self.icon = icon
        self.tint = tint
        self.pinned = pinned
        self.account = account
        self.textSize = textSize
    }

    /// The emoji, or the name's first letter.
    public var badge: String {
        if !icon.isEmpty { return icon }
        return name.first.map { String($0).uppercased() } ?? "•"
    }
}

/// A login: its own cookies and storage. Spaces that share an account share its logins.
public struct Account: Equatable, Hashable, Sendable, Identifiable {
    public var id: String
    public var name: String
    /// The Mac's partition name. Never changes once made, so the phone keys its own cookie store on it.
    public var partition: String
    public var email: String?

    public init(id: String, name: String, partition: String, email: String? = nil) {
        self.id = id
        self.name = name
        self.partition = partition
        self.email = email
    }

    /// The `WKWebsiteDataStore(forIdentifier:)` id for this account's cookies on the phone:
    /// the same for the same account every time, different for every other account.
    public var dataStoreID: UUID {
        var bytes = Array(SHA256.hash(data: Data("cairn-data-store:\(partition)".utf8)).prefix(16))
        bytes[6] = (bytes[6] & 0x0F) | 0x50 // version 5 (name-based)
        bytes[8] = (bytes[8] & 0x3F) | 0x80 // RFC 4122 variant
        return UUID(uuid: (bytes[0], bytes[1], bytes[2], bytes[3], bytes[4], bytes[5], bytes[6], bytes[7], bytes[8], bytes[9], bytes[10], bytes[11], bytes[12], bytes[13], bytes[14], bytes[15]))
    }
}

public let mainAccountID = "main"
public let mainPartition = "persist:cairn"
public let spaceTints = ["#d4573b", "#2f6fdf", "#3aa676", "#c28a1e", "#8a5cf6", "#d0457f", "#2a9bb0", "#6b6f78"]
public let textSizes: [Double] = [0.9, 1, 1.1, 1.25, 1.5]

/// A page sent from a computer with "Send to phone" (kept a week, twenty at most).
public struct SentTab: Equatable, Sendable, Identifiable {
    public var url: String
    public var title: String
    /// ms since 1970.
    public var at: Double
    public var id: String { "\(url) \(at)" }

    public init(url: String, title: String, at: Double) {
        self.url = url
        self.title = title
        self.at = at
    }
}

public struct Library: Equatable, Sendable {
    public var spaces: [Space]
    public var favorites: [String]
    public var items: [String: Item]
    /// Main first, always there.
    public var accounts: [Account]
    /// Sent to the phone from a computer, newest first.
    public var sent: [SentTab]

    public init(spaces: [Space], favorites: [String] = [], items: [String: Item] = [:], accounts: [Account] = [Library.mainAccount()], sent: [SentTab] = []) {
        self.spaces = spaces
        self.favorites = favorites
        self.items = items
        self.accounts = accounts
        self.sent = sent
    }

    /// readSent on the Mac: web pages only, a week at most, twenty newest.
    public static func readSent(_ raw: JSON?, now: Double = Date().timeIntervalSince1970 * 1000) -> [SentTab] {
        let cutoff = now - 7 * 86_400_000
        var seen: Set<String> = []
        var out: [SentTab] = []
        for t in raw?.array ?? [] {
            guard let url = t["url"]?.string, url.matches("^https?://", caseInsensitive: true),
                  let at = t["at"]?.number, at >= cutoff else { continue }
            let tab = SentTab(url: url.jsPrefix(4000), title: (t["title"]?.string ?? "").jsPrefix(300), at: at)
            if seen.insert(tab.id).inserted { out.append(tab) }
        }
        return Array(out.sorted { $0.at > $1.at }.prefix(20))
    }

    public static func mainAccount() -> Account {
        Account(id: mainAccountID, name: "Main", partition: mainPartition)
    }

    /// What the phone starts with when there's no Mac to read from.
    public static func standalone() -> Library {
        Library(spaces: [Space(id: "space_phone", name: "Personal")])
    }

    /// The account a space browses as (the main one when its own is gone).
    public func account(of space: Space?) -> Account {
        accounts.first { $0.id == space?.account } ?? accounts.first ?? Library.mainAccount()
    }

    public func tab(_ id: String) -> LibraryTab? {
        if case let .tab(t)? = items[id] { return t }
        return nil
    }

    public func folder(_ id: String) -> Folder? {
        if case let .folder(f)? = items[id] { return f }
        return nil
    }

    /// Every tab inside a list, folders opened up.
    public func tabs(in ids: [String], depth: Int = 0) -> [LibraryTab] {
        guard depth <= 32 else { return [] }
        return ids.flatMap { id -> [LibraryTab] in
            switch items[id] {
            case let .tab(t)?: [t]
            case let .folder(f)?: tabs(in: f.children, depth: depth + 1)
            case nil: []
            }
        }
    }

    /// The library in a library.json, or nil when it's unusable. The Mac would start a fresh
    /// library at that point; the phone keeps what it showed before instead.
    public static func read(_ data: Data) -> Library? {
        guard let raw = JSON.parse(data) else { return nil }
        return read(raw)
    }

    public static func read(_ raw: JSON) -> Library? {
        guard raw["version"]?.number == Double(libraryVersion),
              let rawSpaces = raw["spaces"]?.array, !rawSpaces.isEmpty,
              let rawItems = raw["items"]?.object else { return nil }

        var items: [String: Item] = [:]
        for (id, item) in rawItems {
            switch item["kind"]?.string {
            case "tab":
                guard let url = item["url"]?.string else { continue }
                items[id] = .tab(LibraryTab(id: id, url: url, title: item["title"]?.string ?? "", rename: item["rename"]?.string, favicon: item["favicon"]?.string))
            case "folder":
                guard let children = item["children"]?.array else { continue }
                // Children are checked once every item is in, below.
                items[id] = .folder(Folder(id: id, name: item["name"]?.string ?? "Folder", children: children.compactMap(\.string), open: item["open"]?.bool ?? false))
            default: continue
            }
        }
        let known = { (ids: JSON?) -> [String] in
            (ids?.array ?? []).compactMap(\.string).filter { items[$0] != nil }
        }

        var spaces: [Space] = []
        var isolated: Set<String> = []
        for s in rawSpaces {
            guard let id = s["id"]?.string, s["private"]?.bool != true else { continue }
            let tint = s["tint"]?.string.flatMap { $0.matches("^#[0-9a-f]{6}$", caseInsensitive: true) ? $0 : nil } ?? spaceTints[0]
            var space = Space(id: id, name: jsString(s["name"]) ?? "Space", icon: jsString(s["icon"]) ?? "", tint: tint, pinned: known(s["pinned"]), account: s["account"]?.string)
            if let size = s["textSize"]?.number, textSizes.contains(size), size != 1 { space.textSize = size }
            space.routes = Array((s["routes"]?.array ?? []).compactMap { $0.string.flatMap(cleanRoute) }.prefix(100))
            space.schedule = Array((s["schedule"]?.array ?? []).compactMap(ScheduleSlot.read).prefix(50))
            if s["isolated"]?.bool == true { isolated.insert(id) }
            spaces.append(space)
        }
        guard !spaces.isEmpty else { return nil }

        var accounts = readAccounts(raw["accounts"])
        for i in spaces.indices {
            // A "Separate logins" space from before accounts becomes an account of its own.
            if isolated.contains(spaces[i].id), spaces[i].account == nil {
                let account = Account(id: "acct_\(spaces[i].id)", name: spaces[i].name, partition: "persist:cairn-space-\(spaces[i].id)")
                accounts.append(account)
                spaces[i].account = account.id
            }
            if let a = spaces[i].account, a == mainAccountID || !accounts.contains(where: { $0.id == a }) { spaces[i].account = nil }
        }
        for (id, item) in items {
            if case var .folder(f) = item {
                f.children = f.children.filter { items[$0] != nil }
                items[id] = .folder(f)
            }
        }
        return Library(spaces: spaces, favorites: known(raw["favorites"]), items: items, accounts: accounts, sent: readSent(raw["sent"]))
    }

    private static func readAccounts(_ raw: JSON?) -> [Account] {
        var main = mainAccount()
        var out: [Account] = []
        for a in raw?.array ?? [] {
            guard let id = a["id"]?.string, let name = a["name"]?.string else { continue }
            if id == mainAccountID {
                let cut = name.jsPrefix(40)
                if !cut.isEmpty { main.name = cut }
                if let email = a["email"]?.string { main.email = email }
                continue
            }
            // Partitions are Cairn's own names; anything else in the file is ignored.
            guard let partition = a["partition"]?.string,
                  partition.matches(#"^persist:cairn-(space|account)-[A-Za-z0-9_-]+$"#),
                  !out.contains(where: { $0.id == id }) else { continue }
            out.append(Account(id: id, name: name.jsPrefix(40), partition: partition, email: a["email"]?.string))
        }
        return [main] + out
    }

    /// JavaScript's `String(x ?? fallback)` for the values a hand-edited file can hold.
    private static func jsString(_ v: JSON?) -> String? {
        switch v {
        case nil, .null?: nil
        case let .string(s)?: s
        case let .bool(b)?: b ? "true" : "false"
        case let .number(n)?: n == n.rounded() && abs(n) < 1e15 ? String(Int(n)) : String(n)
        case .array?, .object?: nil
        }
    }
}

/* ---------- Routes and timetables (the Mac's routeFor, scheduledSpace) ---------- */

/// A weekly time slot. days: 0 = Sunday … 6 = Saturday; times "HH:MM", 24-hour, local.
public struct ScheduleSlot: Equatable, Hashable, Sendable {
    public var days: [Int]
    public var start: String
    public var end: String

    static func minutes(_ hhmm: String) -> Int {
        let p = hhmm.split(separator: ":").compactMap { Int($0) }
        return p.count == 2 ? p[0] * 60 + p[1] : 0
    }

    /// A slot as the Mac keeps it, or nil when it isn't one.
    static func read(_ raw: JSON) -> ScheduleSlot? {
        guard let days = raw["days"]?.array, !days.isEmpty, let start = raw["start"]?.string, let end = raw["end"]?.string else { return nil }
        let nums = days.compactMap(\.number)
        guard nums.count == days.count, nums.allSatisfy({ $0 == $0.rounded() && $0 >= 0 && $0 <= 6 }) else { return nil }
        let time = "^([01][0-9]|2[0-3]):[0-5][0-9]$"
        guard start.matches(time), end.matches(time), minutes(start) < minutes(end) else { return nil }
        return ScheduleSlot(days: Array(Set(nums.map { Int($0) })).sorted(), start: start, end: end)
    }
}

/// A route as typed ("https://Docs.Google.com/") made tidy, or nil if it isn't one.
public func cleanRoute(_ text: String) -> String? {
    var r = text.jsTrimmed.lowercased()
    if let range = r.range(of: "^https?://", options: .regularExpression) { r.removeSubrange(range) }
    if r.hasPrefix("www.") { r.removeFirst(4) }
    while r.hasSuffix("/") { r.removeLast() }
    return r.matches(#"^[a-z0-9-]+(\.[a-z0-9-]+)+(/[^\s]*)?$"#, caseInsensitive: true) ? r : nil
}

/// Does a route ("host" or "host/path") cover this address? Subdomains count; paths match by prefix.
public func routeMatches(_ route: String, _ url: String) -> Bool {
    guard let u = URL(string: url), let scheme = u.scheme?.lowercased(), scheme == "http" || scheme == "https", let rawHost = u.host() else { return false }
    let slash = route.firstIndex(of: "/")
    let host = slash.map { String(route[..<$0]) } ?? route
    let path = slash.map { String(route[$0...]) } ?? ""
    var h = rawHost.lowercased()
    if h.hasPrefix("www.") { h.removeFirst(4) }
    guard h == host || h.hasSuffix(".\(host)") else { return false }
    if path.isEmpty { return true }
    var p = u.path(percentEncoded: true).lowercased()
    if p.isEmpty { p = "/" }
    return p == path || p.hasPrefix(path.hasSuffix("/") ? path : "\(path)/")
}

extension Library {
    /// The space an address belongs to by its routes; the most specific route wins.
    public func routeFor(_ url: String) -> Space? {
        var best: (space: Space, length: Int)?
        for space in spaces {
            for r in space.routes where routeMatches(r, url) && r.count > (best?.length ?? -1) { best = (space, r.count) }
        }
        return best?.space
    }

    /// The space whose time slot is on at this weekday (0 = Sunday) and minute of the day.
    public func scheduledSpace(weekday: Int, minute: Int) -> Space? {
        spaces.first { space in
            space.schedule.contains { $0.days.contains(weekday) && minute >= ScheduleSlot.minutes($0.start) && minute < ScheduleSlot.minutes($0.end) }
        }
    }

    public func scheduledSpace(at date: Date, calendar: Calendar = .current) -> Space? {
        let c = calendar.dateComponents([.weekday, .hour, .minute], from: date)
        return scheduledSpace(weekday: (c.weekday ?? 1) - 1, minute: (c.hour ?? 0) * 60 + (c.minute ?? 0))
    }
}
