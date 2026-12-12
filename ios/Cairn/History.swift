import CairnKit
import Foundation
import Observation

/// Pages visited on this phone, kept only on this phone, for the address bar's suggestions.
/// Off when the Setup turns history off; private tabs never add to it.
@MainActor @Observable
final class History {
    struct Visit: Codable, Hashable {
        var url: String
        var title: String
        var at: Date
        var count: Int
    }

    /// Most recent first, one entry per address.
    private(set) var visits: [Visit] = []
    @ObservationIgnored private var saving: Task<Void, Never>?
    static let file = "history.json"
    static let limit = 5000

    init() {
        if let data = Cache.load(Self.file), let v = try? JSONDecoder().decode([Visit].self, from: data) { visits = v }
    }

    func record(url: String, title: String) {
        guard let u = URL(string: url), u.scheme == "https" || u.scheme == "http" else { return }
        if let i = visits.firstIndex(where: { $0.url == url }) {
            var v = visits.remove(at: i)
            v.at = .now
            v.count += 1
            if !title.isEmpty { v.title = title }
            visits.insert(v, at: 0)
        } else {
            visits.insert(Visit(url: url, title: title, at: .now, count: 1), at: 0)
            if visits.count > Self.limit { visits.removeLast(visits.count - Self.limit) }
        }
        save()
    }

    /// A page's title arrives after its address: fill it in without counting a second visit.
    func retitle(url: String, title: String) {
        guard !title.isEmpty, let i = visits.firstIndex(where: { $0.url == url }), visits[i].title != title else { return }
        visits[i].title = title
        save()
    }

    func clear() {
        visits = []
        saving?.cancel()
        Cache.remove(Self.file)
    }

    /// Pages whose address or title has every word typed. Sites you go to often come first.
    func matches(_ query: String, limit: Int = 6) -> [Visit] {
        let words = query.lowercased().split(whereSeparator: \.isWhitespace).map(String.init)
        guard !words.isEmpty else { return [] }
        let now = Date.now
        func score(_ v: Visit) -> Double {
            let host = URL(string: v.url)?.host()?.lowercased().replacingOccurrences(of: "www.", with: "", options: .anchored) ?? ""
            let days = now.timeIntervalSince(v.at) / 86_400
            return Double(v.count) / (1 + days / 7) + (host.hasPrefix(words[0]) ? 50 : 0)
        }
        return visits
            .filter { v in
                let hay = "\(v.url) \(v.title)".lowercased()
                return words.allSatisfy { hay.contains($0) }
            }
            .prefix(500)
            .sorted { score($0) > score($1) }
            .prefix(limit)
            .map { $0 }
    }

    private func save() {
        saving?.cancel()
        let snapshot = visits
        saving = Task {
            try? await Task.sleep(for: .seconds(1))
            guard !Task.isCancelled else { return }
            let data = await Task.detached { try? JSONEncoder().encode(snapshot) }.value
            if let data { Cache.save(data, as: Self.file) }
        }
    }
}

/// Search suggestions from the search engine, only when the Setup turns them on (as on the
/// Mac): what's typed goes to the engine as you type. Sent without cookies.
enum WebSuggestions {
    static let session: URLSession = {
        let config = URLSessionConfiguration.ephemeral
        config.httpCookieAcceptPolicy = .never
        config.httpShouldSetCookies = false
        config.timeoutIntervalForRequest = 4
        return URLSession(configuration: config)
    }()

    static func fetch(_ query: String, engine: SearchEngine) async -> [String] {
        let text = query.jsTrimmed
        guard text.count >= 2, !text.matches("^[a-z]+://", caseInsensitive: true) else { return [] }
        let q = encodeURIComponent(text)
        let address: String
        switch engine {
        case .duckduckgo: address = "https://duckduckgo.com/ac/?q=\(q)&type=list"
        case .google: address = "https://suggestqueries.google.com/complete/search?client=firefox&q=\(q)"
        case .brave: address = "https://search.brave.com/api/suggest?q=\(q)"
        default: return []
        }
        guard let url = URL(string: address), let (data, _) = try? await session.data(from: url),
              let body = try? JSONSerialization.jsonObject(with: data) as? [Any], body.count > 1,
              let list = body[1] as? [Any] else { return [] }
        return Array(list.compactMap { $0 as? String }.prefix(5))
    }
}
