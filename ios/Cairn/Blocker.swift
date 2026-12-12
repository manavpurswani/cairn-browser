import CairnKit
import Foundation
import Observation
import WebKit

/// Ad and tracker blocking: EasyList and EasyPrivacy, turned into WebKit content rules on the
/// phone and compiled once in the background. WebKit keeps the compiled rules between launches;
/// the lists are fetched again about once a week. Fetching them is the only network use, and
/// blocking itself sends nothing anywhere.
@MainActor @Observable
final class Blocker {
    enum State: Equatable {
        case off
        /// First run: fetching and compiling. Pages load unblocked meanwhile.
        case preparing
        case ready(rules: Int)
        case failed(String)
    }

    static let lists = [
        URL(string: "https://easylist.to/easylist/easylist.txt")!,
        URL(string: "https://easylist.to/easylist/easyprivacy.txt")!,
    ]
    private static let ids = ["cairn-network", "cairn-cosmetic"]
    private static let updatedKey = "cairn.blocker.updated"
    private static let countKey = "cairn.blocker.rules"
    private static let maxAge: TimeInterval = 7 * 24 * 3600

    private(set) var state: State = .off
    @ObservationIgnored private(set) var compiled: [WKContentRuleList] = []
    @ObservationIgnored var onChange: (() -> Void)?
    @ObservationIgnored private var updating = false

    /// Called on launch and whenever the Setup changes.
    func apply(enabled: Bool) async {
        guard enabled else {
            state = .off
            compiled = []
            onChange?()
            return
        }
        if compiled.isEmpty, let lists = await lookUp() {
            compiled = lists
            state = .ready(rules: UserDefaults.standard.integer(forKey: Self.countKey))
            onChange?()
        }
        let updated = UserDefaults.standard.object(forKey: Self.updatedKey) as? Date ?? .distantPast
        if compiled.isEmpty || Date.now.timeIntervalSince(updated) > Self.maxAge { await update() }
    }

    private func lookUp() async -> [WKContentRuleList]? {
        guard let store = WKContentRuleListStore.default() else { return nil }
        var found: [WKContentRuleList] = []
        for id in Self.ids {
            guard let list = try? await store.contentRuleList(forIdentifier: id) else { return nil }
            found.append(list)
        }
        return found
    }

    /// Fetches the lists, converts and compiles them. Keeps the rules it had if anything fails.
    func update() async {
        guard !updating else { return }
        updating = true
        defer { updating = false }
        if compiled.isEmpty { state = .preparing }
        do {
            var texts: [String] = []
            for url in Self.lists {
                var request = URLRequest(url: url, cachePolicy: .reloadIgnoringLocalCacheData, timeoutInterval: 60)
                request.setValue("text/plain", forHTTPHeaderField: "Accept")
                let (data, response) = try await URLSession.shared.data(for: request)
                guard (response as? HTTPURLResponse)?.statusCode == 200, let text = String(data: data, encoding: .utf8), text.hasPrefix("[Adblock") else {
                    throw BlockerError(String(localized: "The filter lists couldn't be downloaded."))
                }
                texts.append(text)
            }
            let rules = await Task.detached(priority: .utility) { FilterList.convert(texts) }.value
            guard let store = WKContentRuleListStore.default() else { throw BlockerError(String(localized: "WebKit's rule store isn't available.")) }
            let network = try await store.compileContentRuleList(forIdentifier: Self.ids[0], encodedContentRuleList: rules.network)
            // Hiding rules are a bonus: if WebKit refuses them, request blocking still works.
            let cosmetic = try? await store.compileContentRuleList(forIdentifier: Self.ids[1], encodedContentRuleList: rules.cosmetic)
            compiled = [network, cosmetic].compactMap { $0 }
            let count = rules.networkCount + (cosmetic == nil ? 0 : rules.cosmeticCount)
            UserDefaults.standard.set(Date.now, forKey: Self.updatedKey)
            UserDefaults.standard.set(count, forKey: Self.countKey)
            state = .ready(rules: count)
            onChange?()
        } catch {
            if compiled.isEmpty { state = .failed((error as? BlockerError)?.message ?? String(localized: "Blocking couldn't start: \(error.localizedDescription)")) }
        }
    }

    /// When the lists were last fetched.
    var updated: Date? { UserDefaults.standard.object(forKey: Self.updatedKey) as? Date }
}

private struct BlockerError: Error {
    let message: String
    init(_ message: String) { self.message = message }
}
