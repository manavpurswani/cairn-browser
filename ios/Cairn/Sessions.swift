import CairnKit
import Observation
import UIKit
import WebKit

/// The pages kept alive, by tab and account. A handful stay loaded so going back to a
/// tab finds it where you left it; older ones are let go and reload when opened.
@MainActor
final class SessionPool {
    private var sessions: [String: TabSession] = [:]
    private var recent: [String] = []
    private var stores: [UUID: WKWebsiteDataStore] = [:]
    private let limit = 6

    func session(key: String, url: String, account: Account, zoom: Double?) -> TabSession {
        recent.removeAll { $0 == key }
        recent.insert(key, at: 0)
        if let s = sessions[key] { return s }
        let s = TabSession(store: store(for: account), url: url, zoom: zoom)
        sessions[key] = s
        while recent.count > limit, let old = recent.popLast() { sessions[old] = nil }
        return s
    }

    func drop(key: String) {
        sessions[key] = nil
        recent.removeAll { $0 == key }
    }

    /// One cookie store per account, the same one every time, so logins follow the spaces.
    func store(for account: Account) -> WKWebsiteDataStore {
        let id = account.dataStoreID
        if let s = stores[id] { return s }
        let s = WKWebsiteDataStore(forIdentifier: id)
        stores[id] = s
        return s
    }

    /// Signs the phone out of everything in one account: cookies, storage, caches.
    func signOut(_ account: Account) async {
        let keys = sessions.keys.filter { $0.hasPrefix("\(account.id)|") }
        for key in keys { drop(key: key) }
        let store = store(for: account)
        let records = await store.dataRecords(ofTypes: WKWebsiteDataStore.allWebsiteDataTypes())
        await store.removeData(ofTypes: WKWebsiteDataStore.allWebsiteDataTypes(), for: records)
    }
}

/// One page: its web view and what the toolbar shows about it.
@MainActor @Observable
final class TabSession: NSObject {
    @ObservationIgnored let webView: WKWebView
    private(set) var url: URL?
    private(set) var title = ""
    private(set) var progress = 0.0
    private(set) var loading = false
    private(set) var canGoBack = false
    private(set) var canGoForward = false
    /// Set when a page failed to load, cleared by the next load.
    private(set) var failure: String?
    @ObservationIgnored private var watches: [NSKeyValueObservation] = []
    @ObservationIgnored var onChange: ((URL?, String) -> Void)?

    init(store: WKWebsiteDataStore, url: String, zoom: Double?) {
        let config = WKWebViewConfiguration()
        config.websiteDataStore = store
        config.allowsInlineMediaPlayback = true
        config.defaultWebpagePreferences.preferredContentMode = .mobile
        webView = WKWebView(frame: .zero, configuration: config)
        super.init()
        webView.allowsBackForwardNavigationGestures = true
        webView.navigationDelegate = self
        webView.uiDelegate = self
        if let zoom { webView.pageZoom = zoom }
        #if DEBUG
        webView.isInspectable = true
        #endif
        watches = [
            webView.observe(\.url, options: [.initial, .new]) { [weak self] v, _ in Task { @MainActor in self?.sync(v) } },
            webView.observe(\.title, options: [.new]) { [weak self] v, _ in Task { @MainActor in self?.sync(v) } },
            webView.observe(\.estimatedProgress, options: [.new]) { [weak self] v, _ in Task { @MainActor in self?.progress = v.estimatedProgress } },
            webView.observe(\.isLoading, options: [.new]) { [weak self] v, _ in Task { @MainActor in self?.loading = v.isLoading } },
            webView.observe(\.canGoBack, options: [.new]) { [weak self] v, _ in Task { @MainActor in self?.canGoBack = v.canGoBack } },
            webView.observe(\.canGoForward, options: [.new]) { [weak self] v, _ in Task { @MainActor in self?.canGoForward = v.canGoForward } },
        ]
        load(url)
    }

    func load(_ address: String) {
        guard isNavigable(address), let u = URL(string: address) else { return }
        failure = nil
        webView.load(URLRequest(url: u))
    }

    func reload() {
        failure = nil
        if webView.url == nil, let url { webView.load(URLRequest(url: url)) } else { webView.reload() }
    }

    private func sync(_ v: WKWebView) {
        if let u = v.url { url = u }
        title = v.title ?? ""
        onChange?(url, title)
    }
}

extension TabSession: WKNavigationDelegate, WKUIDelegate {
    func webView(_ webView: WKWebView, decidePolicyFor action: WKNavigationAction) async -> WKNavigationActionPolicy {
        guard let url = action.request.url else { return .cancel }
        // Frames inside a page load what the page needs (data:, blob:); only the page itself is limited.
        if action.targetFrame?.isMainFrame == false { return url.scheme?.lowercased() == "file" ? .cancel : .allow }
        if isNavigable(url.absoluteString) { return .allow }
        if opensInAnotherApp(url), action.navigationType == .linkActivated { await UIApplication.shared.open(url) }
        return .cancel
    }

    /// Links that ask for a new window open here instead; the page keeps one place.
    func webView(_ webView: WKWebView, createWebViewWith configuration: WKWebViewConfiguration, for action: WKNavigationAction, windowFeatures: WKWindowFeatures) -> WKWebView? {
        if action.targetFrame == nil, let url = action.request.url, isNavigable(url.absoluteString) { webView.load(action.request) }
        return nil
    }

    func webView(_ webView: WKWebView, didFailProvisionalNavigation navigation: WKNavigation!, withError error: Error) {
        fail(error)
    }

    func webView(_ webView: WKWebView, didFail navigation: WKNavigation!, withError error: Error) {
        fail(error)
    }

    func webView(_ webView: WKWebView, didCommit navigation: WKNavigation!) {
        failure = nil
    }

    func webViewWebContentProcessDidTerminate(_ webView: WKWebView) {
        reload()
    }

    private func fail(_ error: Error) {
        let e = error as NSError
        // A load replaced by another one isn't a failure.
        if e.domain == NSURLErrorDomain, e.code == NSURLErrorCancelled { return }
        if e.domain == "WebKitErrorDomain", e.code == 102 { return } // frame load interrupted (a download, a policy change)
        failure = e.localizedDescription
    }
}
