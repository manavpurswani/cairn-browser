import CairnKit
import Observation
import SwiftUI

/// A tab only this phone has: what you opened from the address bar or a link. They stay on
/// the phone, like today's tabs stay on each Mac.
struct PhoneTab: Codable, Identifiable, Hashable {
    var id: String
    var url: String
    var title: String
}

/// What's on screen when a page is open.
struct OpenTab: Equatable {
    enum Kind: Equatable { case favorite, pinned, phone }
    var tabID: String
    var spaceID: String
    var kind: Kind
    var url: String

    /// Web sessions are kept per tab and per account, so a favorite opened in two spaces
    /// with different logins is two separate pages.
    func sessionKey(account: Account) -> String { "\(account.id)|\(tabID)" }
}

@MainActor @Observable
final class AppStore {
    enum Source: Equatable {
        /// First run: nothing chosen yet.
        case unset
        /// Started without a Mac: one space, the phone's own.
        case standalone
        /// Reading the Mac's iCloud folder.
        case mac
    }

    private(set) var setup = Setup.classic
    private(set) var library = Library.standalone()
    private(set) var source: Source = .unset
    private(set) var refreshing = false
    /// Shown above the spaces when the last read failed; the last good copy stays on screen.
    private(set) var problem: String?
    private(set) var lastRead: Date?

    var spaceID: String = UserDefaults.standard.string(forKey: "cairn.space") ?? "" {
        didSet { UserDefaults.standard.set(spaceID, forKey: "cairn.space") }
    }

    var openTab: OpenTab?
    private(set) var phoneTabs: [String: [PhoneTab]] = [:]

    let sessions = SessionPool()
    let blocker = Blocker()

    init() {
        #if DEBUG
        // UI tests start every run from a fresh install's state.
        if UserDefaults.standard.bool(forKey: "CairnReset") {
            for key in ["cairn.space", "cairn.standalone", "cairn.folderBookmark"] { UserDefaults.standard.removeObject(forKey: key) }
            for name in ["phone-tabs.json", SyncFolder.setupFile, SyncFolder.libraryFile] { Cache.remove(name) }
            spaceID = ""
        }
        #endif
        if let data = Cache.load("phone-tabs.json"), let tabs = try? JSONDecoder().decode([String: [PhoneTab]].self, from: data) { phoneTabs = tabs }
        if UserDefaults.standard.bool(forKey: "cairn.standalone") { source = .standalone }
        if SyncFolder.hasFolder || SyncFolder.resolve() != nil { source = .mac }
        if source == .mac {
            if let data = Cache.load(SyncFolder.setupFile) { setup = Setup.read(data) }
            if let data = Cache.load(SyncFolder.libraryFile), let lib = Library.read(data) { library = lib }
        }
        if !library.spaces.contains(where: { $0.id == spaceID }) { spaceID = library.spaces[0].id }
        sessions.allowsAds = { [weak self] host in self?.setup.allowsAds(host: host) ?? false }
        sessions.openInNewTab = { [weak self] url in self?.addTab(url.absoluteString, in: self?.openTab?.spaceID) }
        blocker.onChange = { [weak self] in
            guard let self else { return }
            sessions.rules = blocker.compiled
        }
    }

    var colorScheme: ColorScheme? {
        switch setup.themeMode {
        case .system: nil
        case .light: .light
        case .dark: .dark
        }
    }

    var currentSpace: Space { library.spaces.first { $0.id == spaceID } ?? library.spaces[0] }

    func space(_ id: String) -> Space? { library.spaces.first { $0.id == id } }

    func tint(of space: Space) -> UIColor { UIColor(hex: space.tint) ?? UIColor(hex: spaceTints[0])! }

    /* ---------- Where the spaces come from ---------- */

    func start() async {
        await foreground()
        #if DEBUG
        // Screenshots: open a page straight away, since the simulator is driven without taps.
        if let url = UserDefaults.standard.string(forKey: "CairnDemoOpen") { go(url) }
        #endif
    }

    /// Back on screen: the Mac may have changed things, and blocking may need (re)starting.
    func foreground() async {
        await refresh()
        // Cheap when the rules are compiled and fresh: it only refetches when they're a week old or never worked.
        if setup.blockAds || blocker.state != .off { await blocker.apply(enabled: setup.blockAds) }
    }

    /// Reads the Mac's files again. Keeps showing the last good copy if they can't be read.
    func refresh() async {
        guard source == .mac, !refreshing, let folder = SyncFolder.resolve() else { return }
        refreshing = true
        defer { refreshing = false }
        let contents = await Task.detached(priority: .userInitiated) { SyncFolder.read(folder) }.value
        problem = contents.problem
        if let data = contents.setup {
            setup = Setup.read(data)
            Cache.save(data, as: SyncFolder.setupFile)
        }
        if let data = contents.library {
            if let lib = Library.read(data) {
                library = lib
                Cache.save(data, as: SyncFolder.libraryFile)
            } else {
                problem = "Your Mac's library.json couldn't be read, so these are the spaces from last time."
            }
        }
        if contents.problem == nil { lastRead = .now }
        if !library.spaces.contains(where: { $0.id == spaceID }) { spaceID = library.spaces[0].id }
        if let open = openTab, space(open.spaceID) == nil { openTab = nil }
    }

    /// Returns a reason to show when the folder isn't Cairn's.
    func useFolder(_ url: URL) async -> String? {
        if let reason = SyncFolder.remember(url) { return reason }
        source = .mac
        UserDefaults.standard.set(false, forKey: "cairn.standalone")
        await refresh()
        return nil
    }

    func startWithoutMac() {
        source = .standalone
        UserDefaults.standard.set(true, forKey: "cairn.standalone")
    }

    /// Stops reading the Mac's folder. The phone's own tabs and logins stay.
    func disconnect() {
        SyncFolder.forget()
        Cache.remove(SyncFolder.setupFile)
        Cache.remove(SyncFolder.libraryFile)
        setup = .classic
        library = .standalone()
        problem = nil
        lastRead = nil
        openTab = nil
        spaceID = library.spaces[0].id
        startWithoutMac()
    }

    /* ---------- Tabs ---------- */

    func tabs(in spaceID: String) -> [PhoneTab] { phoneTabs[spaceID] ?? [] }

    func open(_ tab: LibraryTab, kind: OpenTab.Kind) {
        openTab = OpenTab(tabID: tab.id, spaceID: spaceID, kind: kind, url: tab.url)
    }

    func open(_ tab: PhoneTab) {
        openTab = OpenTab(tabID: tab.id, spaceID: spaceID, kind: .phone, url: tab.url)
    }

    /// Opens what was typed in the address bar as a new tab in this space.
    func go(_ text: String) {
        let url = resolveInput(text, search: setup.search)
        addTab(url, in: spaceID)
    }

    /// A new tab on this phone, in a space (the one on screen by default), opened straight away.
    func addTab(_ url: String, in space: String? = nil) {
        guard isNavigable(url) else { return }
        let target = space.flatMap { self.space($0)?.id } ?? spaceID
        let tab = PhoneTab(id: "phone_\(UUID().uuidString.prefix(8))", url: url, title: "")
        phoneTabs[target, default: []].insert(tab, at: 0)
        savePhoneTabs()
        spaceID = target
        open(tab)
    }

    func close(_ tab: PhoneTab, in spaceID: String) {
        phoneTabs[spaceID]?.removeAll { $0.id == tab.id }
        for account in library.accounts { sessions.drop(key: "\(account.id)|\(tab.id)") }
        if openTab?.tabID == tab.id { openTab = nil }
        savePhoneTabs()
    }

    func closeAll(in spaceID: String) {
        for tab in tabs(in: spaceID) { close(tab, in: spaceID) }
    }

    /// A phone tab's page changed: remember where it is, so it reopens there.
    func update(tabID: String, in spaceID: String, url: String?, title: String) {
        guard let i = phoneTabs[spaceID]?.firstIndex(where: { $0.id == tabID }) else { return }
        var tab = phoneTabs[spaceID]![i]
        if let url, isNavigable(url) { tab.url = url }
        if !title.isEmpty { tab.title = title }
        guard tab != phoneTabs[spaceID]![i] else { return }
        phoneTabs[spaceID]![i] = tab
        savePhoneTabs()
    }

    private func savePhoneTabs() {
        // Only spaces that still exist; a space deleted on the Mac takes its phone tabs with it.
        let known = Set(library.spaces.map(\.id))
        let kept = phoneTabs.filter { known.contains($0.key) && !$0.value.isEmpty }
        if let data = try? JSONEncoder().encode(kept) { Cache.save(data, as: "phone-tabs.json") }
    }
}
