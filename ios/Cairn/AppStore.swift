import CairnKit
import Observation
import SwiftUI

/// A tab only this phone has: what you opened from the address bar or a link. They stay on
/// the phone, like today's tabs stay on each Mac.
struct PhoneTab: Codable, Identifiable, Hashable {
    var id: String
    var url: String
    var title: String
    /// Last opened; tabs left alone longer than the Setup's archiveAfterHours are archived.
    var lastActive: Date?
}

/// A phone tab that was archived after going unused, so it can be found again.
struct ArchivedTab: Codable, Identifiable, Hashable {
    var id: String
    var url: String
    var title: String
    var spaceName: String
    var archivedAt: Date
}

/// What's on screen when a page is open.
struct OpenTab: Equatable {
    enum Kind: Equatable { case favorite, pinned, phone, privateTab }
    var tabID: String
    var spaceID: String
    var kind: Kind
    var url: String

    /// Web sessions are kept per tab and per account, so a favorite opened in two spaces
    /// with different logins is two separate pages.
    func sessionKey(account: Account) -> String { kind == .privateTab ? "private|\(tabID)" : "\(account.id)|\(tabID)" }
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

    private(set) var setup = Setup.classic {
        didSet { if setup != oldValue { setupChanged() } }
    }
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
    /// Sites where blocking was turned off on this phone (the Setup is read-only here).
    private(set) var phoneAllowsAds: Set<String> = []

    /// Set to put the cursor in the home screen's address bar (⌘T from a page).
    var focusAddress = false
    private(set) var phoneTabs: [String: [PhoneTab]] = [:]
    /// Private tabs: in memory only, gone when they're closed or the app quits.
    private(set) var privateTabs: [String: [PhoneTab]] = [:]
    private(set) var archive: [ArchivedTab] = []
    /// A short note at the bottom of the screen ("Switched to School").
    private(set) var toast: String?
    @ObservationIgnored private var toastTask: Task<Void, Never>?
    /// The timetable slot last acted on, so each one switches spaces once.
    @ObservationIgnored private var lastSlot: String??

    let sessions = SessionPool()
    let blocker = Blocker()
    let history = History()

    init() {
        #if DEBUG
        // UI tests start every run from a fresh install's state.
        if UserDefaults.standard.bool(forKey: "CairnReset") {
            for key in ["cairn.space", "cairn.standalone", "cairn.folderBookmark", "cairn.allowAds"] { UserDefaults.standard.removeObject(forKey: key) }
            for name in ["phone-tabs.json", "phone-archive.json", History.file, SyncFolder.setupFile, SyncFolder.libraryFile] { Cache.remove(name) }
            spaceID = ""
        }
        #endif
        if let data = Cache.load("phone-tabs.json"), let tabs = try? JSONDecoder().decode([String: [PhoneTab]].self, from: data) {
            // Tabs from before archiving count as used now, so an update doesn't archive them all.
            phoneTabs = tabs.mapValues { $0.map { var t = $0; t.lastActive = t.lastActive ?? .now; return t } }
        }
        phoneAllowsAds = Set(UserDefaults.standard.stringArray(forKey: "cairn.allowAds") ?? [])
        if let data = Cache.load("phone-archive.json"), let a = try? JSONDecoder().decode([ArchivedTab].self, from: data) { archive = a }
        if UserDefaults.standard.bool(forKey: "cairn.standalone") { source = .standalone }
        if SyncFolder.hasFolder || SyncFolder.resolve() != nil { source = .mac }
        if source == .mac {
            if let data = Cache.load(SyncFolder.setupFile) { setup = Setup.read(data) }
            if let data = Cache.load(SyncFolder.libraryFile), let lib = Library.read(data) { library = lib }
        }
        if !library.spaces.contains(where: { $0.id == spaceID }) { spaceID = library.spaces[0].id }
        sessions.allowsAds = { [weak self] host in self?.allowsAds(host: host) ?? false }
        sessions.zoomFor = { [weak self] host, spaceID in
            guard let self else { return 1 }
            return setup.zoom(host: host, space: spaceID.flatMap(space) ?? currentSpace)
        }
        sessions.openTab = { [weak self] url, spaceID, isPrivate in
            self?.addTab(url.absoluteString, in: spaceID, routed: spaceID == nil, isPrivate: isPrivate)
        }
        sessions.route = { [weak self] url, from in self?.route(url, from: from) ?? false }
        sessions.visited = { [weak self] url, title in
            guard let self, setup.history else { return }
            history.record(url: url.absoluteString, title: title)
        }
        sessions.retitled = { [weak self] url, title in
            guard let self, setup.history else { return }
            history.retitle(url: url.absoluteString, title: title)
        }
        sessions.spaces = { [weak self] in self?.library.spaces.map { ($0.id, $0.name) } ?? [] }
        setupChanged()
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
        archiveStale()
        checkSchedule()
        // Cheap when the rules are compiled and fresh: it only refetches when they're a week old or
        // never worked. Not awaited: a first download mustn't hold up the spaces or a page.
        if setup.blockAds || blocker.state != .off {
            let enabled = setup.blockAds
            Task { await blocker.apply(enabled: enabled) }
        }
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
                problem = String(localized: "Your Mac's library.json couldn't be read, so these are the spaces from last time.")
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
    func privateTabs(in spaceID: String) -> [PhoneTab] { privateTabs[spaceID] ?? [] }

    func open(_ tab: LibraryTab, kind: OpenTab.Kind) {
        openTab = OpenTab(tabID: tab.id, spaceID: spaceID, kind: kind, url: tab.url)
    }

    func open(_ tab: PhoneTab, isPrivate: Bool = false) {
        if !isPrivate, let i = phoneTabs[spaceID]?.firstIndex(where: { $0.id == tab.id }) {
            phoneTabs[spaceID]![i].lastActive = .now
            savePhoneTabs()
        }
        openTab = OpenTab(tabID: tab.id, spaceID: spaceID, kind: isPrivate ? .privateTab : .phone, url: tab.url)
    }

    /// Opens what was typed in the address bar as a new tab: in the space its site belongs to
    /// (routes), otherwise the one on screen.
    func go(_ text: String, isPrivate: Bool = false) {
        let url = resolveInput(text, search: setup.search)
        addTab(url, in: spaceID, routed: true, isPrivate: isPrivate)
    }

    /// A new tab on this phone, opened straight away. With routed, a space whose routes claim
    /// the address gets it, as on the Mac; otherwise the given space, or the one on screen.
    func addTab(_ url: String, in space: String? = nil, routed: Bool = false, isPrivate: Bool = false) {
        guard isNavigable(url) else { return }
        let claimed = routed && !isPrivate ? library.routeFor(url)?.id : nil
        let target = claimed ?? space.flatMap { self.space($0)?.id } ?? spaceID
        let tab = PhoneTab(id: "\(isPrivate ? "private" : "phone")_\(UUID().uuidString.prefix(8))", url: url, title: "", lastActive: .now)
        if isPrivate {
            privateTabs[target, default: []].insert(tab, at: 0)
        } else {
            phoneTabs[target, default: []].insert(tab, at: 0)
            savePhoneTabs()
        }
        if target != spaceID, let name = self.space(target)?.name, claimed != nil { show(String(localized: "Opened in \(name)")) }
        spaceID = target
        open(tab, isPrivate: isPrivate)
    }

    /// A link to a site another space claims, unless this page is itself on that space's sites
    /// (a sign-in moving between them): opens it in that space and returns true.
    func route(_ url: URL, from session: TabSession) -> Bool {
        guard let target = library.routeFor(url.absoluteString), let here = session.spaceID, target.id != here else { return false }
        if let current = session.url?.absoluteString, library.routeFor(current)?.id == target.id { return false }
        addTab(url.absoluteString, in: target.id)
        show(String(localized: "Opened in \(target.name)"))
        return true
    }

    func close(_ tab: PhoneTab, in spaceID: String) {
        if tab.id.hasPrefix("private_") {
            privateTabs[spaceID]?.removeAll { $0.id == tab.id }
            sessions.drop(key: "private|\(tab.id)")
            if openTab?.tabID == tab.id { openTab = nil }
            if privateTabs.values.allSatisfy(\.isEmpty) { sessions.endPrivate() }
            return
        }
        phoneTabs[spaceID]?.removeAll { $0.id == tab.id }
        for account in library.accounts { sessions.drop(key: "\(account.id)|\(tab.id)") }
        if openTab?.tabID == tab.id { openTab = nil }
        savePhoneTabs()
    }

    func closeAll(in spaceID: String) {
        for tab in tabs(in: spaceID) { close(tab, in: spaceID) }
    }

    func closeAllPrivate() {
        if openTab?.kind == .privateTab { openTab = nil }
        privateTabs = [:]
        sessions.endPrivate()
    }

    /// A phone tab's page changed: remember where it is, so it reopens there.
    func update(tabID: String, in spaceID: String, url: String?, title: String) {
        let isPrivate = tabID.hasPrefix("private_")
        guard let i = (isPrivate ? privateTabs : phoneTabs)[spaceID]?.firstIndex(where: { $0.id == tabID }) else { return }
        var tab = (isPrivate ? privateTabs : phoneTabs)[spaceID]![i]
        let before = tab
        if let url, isNavigable(url) { tab.url = url }
        if !title.isEmpty { tab.title = title }
        guard tab != before else { return }
        if isPrivate {
            privateTabs[spaceID]![i] = tab
        } else {
            phoneTabs[spaceID]![i] = tab
            savePhoneTabs()
        }
    }

    /* ---------- Archive, timetable, toasts ---------- */

    /// Phone tabs left alone longer than the Setup says go to the archive (0: never).
    func archiveStale(now: Date = .now) {
        let hours = setup.archiveAfterHours
        guard hours > 0 else { return }
        let cutoff = now.addingTimeInterval(-Double(hours) * 3600)
        var moved = false
        for (spaceID, tabs) in phoneTabs {
            let name = space(spaceID)?.name ?? ""
            for tab in tabs where (tab.lastActive ?? now) < cutoff && openTab?.tabID != tab.id {
                archive.insert(ArchivedTab(id: tab.id, url: tab.url, title: tab.title, spaceName: name, archivedAt: now), at: 0)
                phoneTabs[spaceID]?.removeAll { $0.id == tab.id }
                for account in library.accounts { sessions.drop(key: "\(account.id)|\(tab.id)") }
                moved = true
            }
        }
        guard moved else { return }
        if archive.count > 200 { archive.removeLast(archive.count - 200) }
        savePhoneTabs()
        saveArchive()
    }

    func reopen(_ item: ArchivedTab) {
        archive.removeAll { $0.id == item.id }
        saveArchive()
        addTab(item.url)
    }

    func clearArchive() {
        archive = []
        saveArchive()
    }

    /// A space whose class (or work) time has just started comes forward, once per slot.
    func checkSchedule(now: Date = .now) {
        #if DEBUG
        // UI tests run at any hour; a timetable slot mustn't move them to another space.
        if UserDefaults.standard.bool(forKey: "CairnNoSchedule") { return }
        #endif
        let space = library.scheduledSpace(at: now)
        let id = space?.id
        if let last = lastSlot, last == id { return }
        lastSlot = .some(id)
        guard let space, space.id != spaceID, source == .mac else { return }
        spaceID = space.id
        if openTab != nil, openTab?.spaceID != space.id { openTab = nil }
        show(String(localized: "Switched to \(space.name) for its timetable"))
    }

    /// What the address bar offers for what's typed: pages from history (when the Setup keeps
    /// history), then the engine's suggestions (when the Setup turns them on).
    func historyMatches(_ text: String) -> [History.Visit] {
        setup.history ? history.matches(text, limit: 5) : []
    }

    func webSuggestions(_ text: String) async -> [String] {
        setup.searchSuggestions ? await WebSuggestions.fetch(text, engine: setup.search.engine) : []
    }

    /* ---------- Blocking per site ---------- */

    static func siteKey(_ host: String) -> String {
        let h = host.lowercased()
        return h.hasPrefix("www.") ? String(h.dropFirst(4)) : h
    }

    func allowsAds(host: String) -> Bool {
        setup.allowsAds(host: host) || phoneAllowsAds.contains(Self.siteKey(host))
    }

    /// Turns blocking off or back on for one site, on this phone, and reloads the page.
    func setBlocking(_ on: Bool, for session: TabSession) {
        guard let url = session.url, let host = url.host() else { return }
        if on { phoneAllowsAds.remove(Self.siteKey(host)) } else { phoneAllowsAds.insert(Self.siteKey(host)) }
        UserDefaults.standard.set(Array(phoneAllowsAds).sorted(), forKey: "cairn.allowAds")
        session.applyRules(for: url)
        session.reload()
    }

    func blockEverywhereAgain() {
        phoneAllowsAds = []
        UserDefaults.standard.removeObject(forKey: "cairn.allowAds")
    }

    func show(_ text: String) {
        toast = text
        toastTask?.cancel()
        toastTask = Task {
            try? await Task.sleep(for: .seconds(3))
            guard !Task.isCancelled else { return }
            toast = nil
        }
    }

    private func setupChanged() {
        Palette.highContrast = setup.contrast == .high
        Palette.radiusScale = setup.radius.scale
        sessions.siteCSS = setup.sites.filter { $0.css != nil }
    }

    private func saveArchive() {
        if let data = try? JSONEncoder().encode(archive) { Cache.save(data, as: "phone-archive.json") }
    }

    private func savePhoneTabs() {
        // Only spaces that still exist; a space deleted on the Mac takes its phone tabs with it.
        let known = Set(library.spaces.map(\.id))
        let kept = phoneTabs.filter { known.contains($0.key) && !$0.value.isEmpty }
        if let data = try? JSONEncoder().encode(kept) { Cache.save(data, as: "phone-tabs.json") }
    }
}
