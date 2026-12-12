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

    /// Blocking rules every page gets, unless its site is let through.
    var rules: [WKContentRuleList] = [] {
        didSet { sessions.values.forEach { $0.applyRules() } }
    }
    /// Sites the Setup lets show ads.
    var allowsAds: (String) -> Bool = { _ in false }
    /// A link asked for a new window: open it as a new tab in the space.
    var openInNewTab: (URL) -> Void = { _ in }

    func session(key: String, url: String, account: Account, zoom: Double?) -> TabSession {
        recent.removeAll { $0 == key }
        recent.insert(key, at: 0)
        if let s = sessions[key] { return s }
        let s = TabSession(pool: self, configuration: Self.configuration(store: store(for: account)), url: url, zoom: zoom)
        sessions[key] = s
        while recent.count > limit, let old = recent.popLast() { sessions[old] = nil }
        return s
    }

    func drop(key: String) {
        sessions[key] = nil
        recent.removeAll { $0 == key }
    }

    static func configuration(store: WKWebsiteDataStore) -> WKWebViewConfiguration {
        let config = WKWebViewConfiguration()
        config.websiteDataStore = store
        config.allowsInlineMediaPlayback = true
        config.defaultWebpagePreferences.preferredContentMode = .mobile
        // Sites check for Safari's name before letting you sign in (Google) or showing their
        // full page; WebKit leaves it out for apps. This is what Safari on this iOS sends.
        let os = UIDevice.current.systemVersion.split(separator: ".").prefix(2).joined(separator: ".")
        config.applicationNameForUserAgent = "Version/\(os) Mobile/15E148 Safari/604.1"
        return config
    }

    /// One cookie store per account, the same one every time, so logins follow the spaces.
    func store(for account: Account) -> WKWebsiteDataStore {
        let id = account.dataStoreID
        if let s = stores[id] { return s }
        let s = WKWebsiteDataStore(forIdentifier: id)
        stores[id] = s
        return s
    }

    /// Whether this account has any cookies on the phone yet, i.e. has signed in anywhere.
    func hasCookies(_ account: Account) async -> Bool {
        !(await store(for: account).httpCookieStore.allCookies()).isEmpty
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
    @ObservationIgnored private weak var pool: SessionPool?
    private(set) var url: URL?
    private(set) var title = ""
    private(set) var progress = 0.0
    private(set) var loading = false
    private(set) var canGoBack = false
    private(set) var canGoForward = false
    /// Set when a page failed to load, cleared by the next load.
    private(set) var failure: String?
    /// A window the page opened (a sign-in pop-up, say), shown over it until it closes.
    var popup: TabSession?
    /// Set by a pop-up when its page closes it.
    private(set) var closed = false
    /// A file the page sent, ready to share or save.
    var download: Download?
    @ObservationIgnored private var blocking = false
    @ObservationIgnored private var downloadFiles: [ObjectIdentifier: URL] = [:]
    @ObservationIgnored private var watches: [NSKeyValueObservation] = []
    @ObservationIgnored var onChange: ((URL?, String) -> Void)?

    struct Download: Identifiable, Equatable {
        let id = UUID()
        var name: String
        var file: URL?
        var failed = false
    }

    init(pool: SessionPool, configuration: WKWebViewConfiguration, url: String?, zoom: Double?) {
        self.pool = pool
        webView = WKWebView(frame: .zero, configuration: configuration)
        super.init()
        webView.allowsBackForwardNavigationGestures = true
        webView.allowsLinkPreview = true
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
        if let url { load(url) }
    }

    func load(_ address: String) {
        guard isNavigable(address), let u = URL(string: address) else { return }
        failure = nil
        applyRules(for: u)
        webView.load(URLRequest(url: u))
    }

    func reload() {
        failure = nil
        if webView.url == nil, let url { webView.load(URLRequest(url: url)) } else { webView.reload() }
    }

    /// Puts the blocking rules on this page, or takes them off for a site the Setup lets through.
    /// WebKit applies the change from the next load on.
    func applyRules(for next: URL? = nil) {
        let controller = webView.configuration.userContentController
        let host = (next ?? webView.url)?.host() ?? ""
        let rules = pool?.rules ?? []
        let want = !rules.isEmpty && !(pool?.allowsAds(host) ?? false)
        controller.removeAllContentRuleLists()
        if want { rules.forEach(controller.add) }
        blocking = want
    }

    private func sync(_ v: WKWebView) {
        if let u = v.url { url = u }
        title = v.title ?? ""
        onChange?(url, title)
    }
}

extension TabSession: WKNavigationDelegate, WKUIDelegate, WKDownloadDelegate {
    func webView(_ webView: WKWebView, decidePolicyFor action: WKNavigationAction, preferences: WKWebpagePreferences) async -> (WKNavigationActionPolicy, WKWebpagePreferences) {
        guard let url = action.request.url else { return (.cancel, preferences) }
        // Frames inside a page load what the page needs (data:, blob:); only the page itself is limited.
        if action.targetFrame?.isMainFrame == false { return (url.scheme?.lowercased() == "file" ? .cancel : .allow, preferences) }
        if action.shouldPerformDownload { return (.download, preferences) }
        if isNavigable(url.absoluteString) || url.scheme == "blob" {
            if url.scheme == "http" || url.scheme == "https" {
                let allowed = pool?.allowsAds(url.host() ?? "") ?? false
                if allowed == blocking { applyRules(for: url) }
            }
            return (.allow, preferences)
        }
        if opensInAnotherApp(url), action.navigationType == .linkActivated { await UIApplication.shared.open(url) }
        return (.cancel, preferences)
    }

    func webView(_ webView: WKWebView, decidePolicyFor response: WKNavigationResponse) async -> WKNavigationResponsePolicy {
        // What the page can't show (a zip, a calendar file) is a download.
        if response.isForMainFrame, !response.canShowMIMEType { return .download }
        if let http = response.response as? HTTPURLResponse, response.isForMainFrame,
           (http.value(forHTTPHeaderField: "Content-Disposition") ?? "").lowercased().hasPrefix("attachment") { return .download }
        return .allow
    }

    func webView(_ webView: WKWebView, navigationAction: WKNavigationAction, didBecome download: WKDownload) {
        download.delegate = self
    }

    func webView(_ webView: WKWebView, navigationResponse: WKNavigationResponse, didBecome download: WKDownload) {
        download.delegate = self
    }

    func download(_ download: WKDownload, decideDestinationUsing response: URLResponse, suggestedFilename: String) async -> URL? {
        let dir = FileManager.default.temporaryDirectory.appendingPathComponent("Downloads/\(UUID().uuidString)", isDirectory: true)
        try? FileManager.default.createDirectory(at: dir, withIntermediateDirectories: true)
        let name = suggestedFilename.replacingOccurrences(of: "/", with: "_")
        let file = dir.appendingPathComponent(name.isEmpty ? "download" : name)
        downloadFiles[ObjectIdentifier(download)] = file
        self.download = Download(name: file.lastPathComponent)
        return file
    }

    func downloadDidFinish(_ download: WKDownload) {
        self.download?.file = downloadFiles.removeValue(forKey: ObjectIdentifier(download))
    }

    func download(_ download: WKDownload, didFailWithError error: Error, resumeData: Data?) {
        downloadFiles[ObjectIdentifier(download)] = nil
        self.download?.failed = true
    }

    /// A page asking for a new window. A link someone tapped opens as a new tab; a window a
    /// script opens (sign-in pop-ups) shows over the page and can talk back to it.
    func webView(_ webView: WKWebView, createWebViewWith configuration: WKWebViewConfiguration, for action: WKNavigationAction, windowFeatures: WKWindowFeatures) -> WKWebView? {
        guard let url = action.request.url else { return nil }
        if action.navigationType == .linkActivated, isNavigable(url.absoluteString) {
            pool?.openInNewTab(url)
            return nil
        }
        guard let pool else { return nil }
        let popup = TabSession(pool: pool, configuration: configuration, url: nil, zoom: nil)
        self.popup = popup
        return popup.webView
    }

    func webViewDidClose(_ webView: WKWebView) {
        closed = true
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
        // Frame load interrupted: a download took over, or a policy change.
        if e.domain == "WebKitErrorDomain", e.code == 102 { return }
        failure = e.localizedDescription
    }
}
