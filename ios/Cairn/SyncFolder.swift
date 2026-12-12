import Foundation

/// The iCloud Drive/Cairn folder your Mac writes to. You pick it once in the Files picker;
/// the phone keeps a bookmark to it, which needs no special entitlement. The phone only
/// ever reads from it.
enum SyncFolder {
    static let setupFile = "setup.json"
    static let libraryFile = "library.json"
    private static let bookmarkKey = "cairn.folderBookmark"

    struct Contents: Sendable {
        var setup: Data?
        var library: Data?
        /// Something to tell the person, when neither file could be read.
        var problem: String?
    }

    static var hasFolder: Bool { UserDefaults.standard.data(forKey: bookmarkKey) != nil }

    /// Keeps a picked folder, if it looks like Cairn's. Returns a reason when it doesn't.
    static func remember(_ url: URL) -> String? {
        let scoped = url.startAccessingSecurityScopedResource()
        defer { if scoped { url.stopAccessingSecurityScopedResource() } }
        guard holdsCairnFiles(url) else {
            return String(localized: "That folder doesn't have Cairn's files. On your Mac, turn on iCloud sync in Cairn's settings, then pick iCloud Drive › Cairn here.")
        }
        do {
            let data = try url.bookmarkData(options: [], includingResourceValuesForKeys: nil, relativeTo: nil)
            UserDefaults.standard.set(data, forKey: bookmarkKey)
            return nil
        } catch {
            return String(localized: "The phone couldn't keep access to that folder. Try picking it again.")
        }
    }

    static func forget() {
        UserDefaults.standard.removeObject(forKey: bookmarkKey)
    }

    /// The folder's name for settings ("Cairn"), or nil.
    static func folderName() -> String? {
        resolve()?.lastPathComponent
    }

    static func resolve() -> URL? {
        #if DEBUG
        // Screenshots and tests point the app at a folder of fixtures instead of iCloud.
        if let path = UserDefaults.standard.string(forKey: "CairnDemoFolder") { return URL(fileURLWithPath: path, isDirectory: true) }
        #endif
        guard let data = UserDefaults.standard.data(forKey: bookmarkKey) else { return nil }
        var stale = false
        guard let url = try? URL(resolvingBookmarkData: data, options: [], relativeTo: nil, bookmarkDataIsStale: &stale) else { return nil }
        if stale, let fresh = try? url.bookmarkData(options: [], includingResourceValuesForKeys: nil, relativeTo: nil) {
            UserDefaults.standard.set(fresh, forKey: bookmarkKey)
        }
        return url
    }

    /// Reads both files. Slow when iCloud has to download them first, so call it off the main actor.
    static func read(_ folder: URL) -> Contents {
        let scoped = folder.startAccessingSecurityScopedResource()
        defer { if scoped { folder.stopAccessingSecurityScopedResource() } }
        let setup = coordinatedRead(folder.appendingPathComponent(setupFile))
        let library = coordinatedRead(folder.appendingPathComponent(libraryFile))
        var problem: String?
        if setup == nil, library == nil {
            problem = FileManager.default.fileExists(atPath: folder.path)
                ? String(localized: "Couldn't read your spaces from iCloud Drive yet. Check that iCloud Drive is on, then pull down to try again.")
                : String(localized: "The Cairn folder in iCloud Drive is gone. Pick it again in Settings.")
        }
        return Contents(setup: setup, library: library, problem: problem)
    }

    private static func holdsCairnFiles(_ folder: URL) -> Bool {
        let names = (try? FileManager.default.contentsOfDirectory(atPath: folder.path)) ?? []
        // Files iCloud hasn't downloaded yet show up as ".name.icloud" placeholders.
        return [setupFile, libraryFile].contains { names.contains($0) || names.contains(".\($0).icloud") }
    }

    /// A coordinated read, so iCloud downloads the file first and never hands over half a write.
    private static func coordinatedRead(_ url: URL) -> Data? {
        try? FileManager.default.startDownloadingUbiquitousItem(at: url)
        var error: NSError?
        var data: Data?
        NSFileCoordinator(filePresenter: nil).coordinate(readingItemAt: url, options: [], error: &error) { real in
            data = try? Data(contentsOf: real)
        }
        return data
    }
}

/// The last good copies of both files, so the app opens straight to your spaces, offline too.
enum Cache {
    private static var dir: URL {
        let url = FileManager.default.urls(for: .applicationSupportDirectory, in: .userDomainMask)[0]
        try? FileManager.default.createDirectory(at: url, withIntermediateDirectories: true)
        return url
    }

    static func load(_ name: String) -> Data? {
        try? Data(contentsOf: dir.appendingPathComponent(name))
    }

    static func save(_ data: Data, as name: String) {
        try? data.write(to: dir.appendingPathComponent(name), options: [.atomic, .completeFileProtectionUntilFirstUserAuthentication])
    }

    static func remove(_ name: String) {
        try? FileManager.default.removeItem(at: dir.appendingPathComponent(name))
    }
}
