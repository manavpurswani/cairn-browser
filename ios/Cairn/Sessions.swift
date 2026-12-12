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
    /// Private tabs share one store that only lives in memory, replaced when they all close.
    private var privateStore = WKWebsiteDataStore.nonPersistent()
    private let limit = 6

    /// Blocking rules every page gets, unless its site is let through.
    var rules: [WKContentRuleList] = [] {
        didSet { sessions.values.forEach { $0.applyRules() } }
    }
    /// Site rules with CSS, from the Setup. Pages get them from their next load.
    var siteCSS: [SiteRule] = [] {
        didSet { if siteCSS != oldValue { sessions.values.forEach { $0.installSiteCSS() } } }
    }
    /// Sites the Setup lets show ads.
    var allowsAds: (String) -> Bool = { _ in false }
    /// The zoom a page on this host opens at, in this space.
    var zoomFor: (_ host: String, _ spaceID: String?) -> Double = { _, _ in 1 }
    /// A link to a site another space claims: opens it there and returns true.
    var route: (_ url: URL, _ from: TabSession) -> Bool = { _, _ in false }
    /// A page finished loading (not in private tabs).
    var visited: (_ url: URL, _ title: String) -> Void = { _, _ in }
    var retitled: (_ url: URL, _ title: String) -> Void = { _, _ in }
    /// Opens a link as a new tab: in a given space, or wherever its routes say.
    var openTab: (_ url: URL, _ spaceID: String?, _ isPrivate: Bool) -> Void = { _, _, _ in }
    /// The spaces a link can be sent to, for the long-press menu.
    var spaces: () -> [(id: String, name: String)] = { [] }

    func session(key: String, url: String, account: Account, spaceID: String, isPrivate: Bool) -> TabSession {
        recent.removeAll { $0 == key }
        recent.insert(key, at: 0)
        if let s = sessions[key] { return s }
        let store = isPrivate ? privateStore : store(for: account)
        let s = TabSession(pool: self, configuration: Self.configuration(store: store), url: url, spaceID: spaceID, isPrivate: isPrivate)
        sessions[key] = s
        while recent.count > limit, let old = recent.popLast() { sessions[old] = nil }
        return s
    }

    func drop(key: String) {
        sessions[key] = nil
        recent.removeAll { $0 == key }
    }

    /// Every private tab closed: their cookies and storage go with them.
    func endPrivate() {
        for key in sessions.keys where key.hasPrefix("private|") { drop(key: key) }
        privateStore = .nonPersistent()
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

/// The scripts Cairn runs in pages, generated from the Mac's (test/ios-contract.test.ts).
/// They run in Cairn's own content world, out of the page's reach.
enum PageScripts {
    static let world = WKContentWorld.world(name: "cairn")
    static let pageMeta = load("page-meta")
    static let readability = load("Readability")

    private static func load(_ name: String) -> String? {
        Bundle.main.url(forResource: name, withExtension: "js").flatMap { try? String(contentsOf: $0, encoding: .utf8) }
    }
}

/// An article as Readability found it.
struct Article: Equatable, Identifiable {
    let id = UUID()
    var title: String
    var byline: String?
    var siteName: String?
    var content: String
    var url: URL
    /// Shorter than this, it's a page, not an article (the Mac's MIN_ARTICLE_CHARS).
    static let minimumLength = 500
}

/// One page: its web view and what the toolbar shows about it.
@MainActor @Observable
final class TabSession: NSObject {
    @ObservationIgnored let webView: WKWebView
    @ObservationIgnored private weak var pool: SessionPool?
    let spaceID: String?
    let isPrivate: Bool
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
    /// Asks sites for their desktop page.
    private(set) var desktop = false
    /// Text size chosen from the page menu; otherwise the site's or the space's.
    private(set) var textZoom: Double?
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

    init(pool: SessionPool, configuration: WKWebViewConfiguration, url: String?, spaceID: String?, isPrivate: Bool) {
        self.pool = pool
        self.spaceID = spaceID
        self.isPrivate = isPrivate
        webView = WKWebView(frame: .zero, configuration: configuration)
        super.init()
        webView.allowsBackForwardNavigationGestures = true
        webView.allowsLinkPreview = true
        webView.isFindInteractionEnabled = true
        webView.navigationDelegate = self
        webView.uiDelegate = self
        #if DEBUG
        webView.isInspectable = true
        #endif
        installSiteCSS()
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

    func find() {
        webView.findInteraction?.presentFindNavigator(showingReplace: false)
    }

    func setDesktop(_ on: Bool) {
        desktop = on
        // A reload asks again with the other content mode, and so the other user agent.
        reload()
    }

    /// One step bigger or smaller (the Mac's text sizes), or back to the default with nil.
    func stepText(_ direction: Int?) {
        guard let direction else {
            textZoom = nil
            webView.pageZoom = pool?.zoomFor(webView.url?.host() ?? "", spaceID) ?? 1
            return
        }
        let current = webView.pageZoom
        let next = direction > 0 ? textSizes.first { $0 > current + 0.001 } : textSizes.last { $0 < current - 0.001 }
        guard let next else { return }
        textZoom = next
        webView.pageZoom = next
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

    /// The Setup's site CSS, added to matching pages as they start, from Cairn's own world.
    /// The CSS was checked when the Setup was read: nothing in it can load anything.
    func installSiteCSS() {
        let controller = webView.configuration.userContentController
        controller.removeAllUserScripts()
        let rules = (pool?.siteCSS ?? []).compactMap { r in r.css.map { ["m": r.match, "c": $0] } }
        guard !rules.isEmpty, let data = try? JSONSerialization.data(withJSONObject: rules), let json = String(data: data, encoding: .utf8) else { return }
        let source = """
        (() => {
          const h = location.hostname.toLowerCase();
          const css = \(json).filter((r) => r.m.startsWith("*.") ? h.endsWith(r.m.slice(1)) : h === r.m || h.endsWith("." + r.m)).map((r) => r.c).join("\\n");
          if (!css) return;
          const s = document.createElement("style");
          s.textContent = css;
          const add = () => (document.head || document.documentElement).appendChild(s);
          if (document.documentElement) add(); else document.addEventListener("DOMContentLoaded", add, { once: true });
        })();
        """
        controller.addUserScript(WKUserScript(source: source, injectionTime: .atDocumentStart, forMainFrameOnly: true, in: PageScripts.world))
    }

    /// What the page says about itself, for a citation.
    func pageMeta() async -> PageMeta? {
        guard let script = PageScripts.pageMeta, let url = webView.url,
              let d = await evaluate(script) as? [String: Any] else { return nil }
        func s(_ k: String) -> String { d[k] as? String ?? "" }
        return PageMeta(title: s("title"), site: s("site"), url: url.absoluteString, author: s("author"), published: s("published"))
    }

    /// The page's article, or nil when it isn't one.
    func article() async -> Article? {
        guard let script = PageScripts.readability, let url = webView.url else { return nil }
        let code = script + """
        ;(() => {
          const a = new Readability(document.cloneNode(true)).parse();
          return a ? { title: a.title || document.title, byline: a.byline || "", siteName: a.siteName || "", content: a.content || "", length: a.length || 0 } : null;
        })()
        """
        guard let d = await evaluate(code) as? [String: Any], (d["length"] as? Int ?? 0) >= Article.minimumLength,
              let content = d["content"] as? String else { return nil }
        let nonEmpty = { (k: String) in (d[k] as? String).flatMap { $0.isEmpty ? nil : $0 } }
        return Article(title: nonEmpty("title") ?? title, byline: nonEmpty("byline"), siteName: nonEmpty("siteName"), content: content, url: url)
    }

    private func evaluate(_ code: String) async -> Any? {
        await withCheckedContinuation { done in
            webView.evaluateJavaScript(code, in: nil, in: PageScripts.world) { result in
                done.resume(returning: try? result.get())
            }
        }
    }

    private func sync(_ v: WKWebView) {
        if let u = v.url { url = u }
        title = v.title ?? ""
        if !isPrivate, let u = v.url, !title.isEmpty { pool?.retitled(u, title) }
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
                // A link to a site another space claims opens there (the Mac's routeNavigation).
                if !isPrivate, [.linkActivated, .formSubmitted].contains(action.navigationType), pool?.route(url, self) == true {
                    return (.cancel, preferences)
                }
                let allowed = pool?.allowsAds(url.host() ?? "") ?? false
                if allowed == blocking { applyRules(for: url) }
                webView.pageZoom = textZoom ?? pool?.zoomFor(url.host() ?? "", spaceID) ?? 1
            }
            preferences.preferredContentMode = desktop ? .desktop : .mobile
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

    func webView(_ webView: WKWebView, didFinish navigation: WKNavigation!) {
        if !isPrivate, let u = webView.url { pool?.visited(u, webView.title ?? "") }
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
        guard let url = action.request.url, let pool else { return nil }
        if action.navigationType == .linkActivated, isNavigable(url.absoluteString) {
            pool.openTab(url, isPrivate ? spaceID : nil, isPrivate)
            return nil
        }
        let popup = TabSession(pool: pool, configuration: configuration, url: nil, spaceID: spaceID, isPrivate: isPrivate)
        self.popup = popup
        return popup.webView
    }

    func webViewDidClose(_ webView: WKWebView) {
        closed = true
    }

    /// Long-pressing a link: open it as a new tab, or in another space, above the usual actions.
    func webView(_ webView: WKWebView, contextMenuConfigurationForElement elementInfo: WKContextMenuElementInfo, completionHandler: @escaping (UIContextMenuConfiguration?) -> Void) {
        guard let url = elementInfo.linkURL, isNavigable(url.absoluteString), let pool else {
            completionHandler(UIContextMenuConfiguration(identifier: nil, previewProvider: nil) { UIMenu(children: $0) })
            return
        }
        let here = spaceID, isPrivate = isPrivate
        let others = isPrivate ? [] : pool.spaces().filter { $0.id != here }
        completionHandler(UIContextMenuConfiguration(identifier: nil, previewProvider: nil) { suggested in
            var ours: [UIMenuElement] = [
                UIAction(title: isPrivate ? String(localized: "Open in New Private Tab") : String(localized: "Open in New Tab"), image: UIImage(systemName: "plus.square.on.square")) { _ in
                    pool.openTab(url, here, isPrivate)
                },
            ]
            if !others.isEmpty {
                ours.append(UIMenu(title: String(localized: "Open in Space"), image: UIImage(systemName: "square.stack"), children: others.map { s in
                    UIAction(title: s.name) { _ in pool.openTab(url, s.id, false) }
                }))
            }
            return UIMenu(children: [UIMenu(options: .displayInline, children: ours)] + suggested)
        })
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
