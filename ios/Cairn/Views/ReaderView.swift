import CairnKit
import SwiftUI
import WebKit

/// Reader: the article on its own, as on the Mac. Its HTML came from the page, so it's shown
/// with JavaScript off and a policy that only lets images and media load, in a web view that
/// keeps nothing. Tapping a link opens it as a new tab.
struct ReaderView: View {
    let article: Article
    let font: ThemeFont
    let rules: [WKContentRuleList]
    let openLink: (URL) -> Void
    @Environment(\.colorScheme) private var scheme
    @Environment(\.dismiss) private var dismiss

    var body: some View {
        NavigationStack {
            ReaderWeb(html: Self.html(article, dark: scheme == .dark, font: font), base: article.url, rules: rules, openLink: openLink)
                .ignoresSafeArea(edges: .bottom)
                .navigationTitle(article.siteName ?? article.url.host() ?? "")
                .navigationBarTitleDisplayMode(.inline)
                .toolbar {
                    ToolbarItem(placement: .confirmationAction) { Button("Done") { dismiss() } }
                    ToolbarItem(placement: .topBarLeading) {
                        ShareLink(item: article.url) { Image(systemName: "square.and.arrow.up") }.accessibilityLabel("Share")
                    }
                }
        }
    }

    static func escape(_ s: String) -> String {
        s.replacingOccurrences(of: "&", with: "&amp;").replacingOccurrences(of: "<", with: "&lt;")
            .replacingOccurrences(of: ">", with: "&gt;").replacingOccurrences(of: "\"", with: "&quot;").replacingOccurrences(of: "'", with: "&#39;")
    }

    /// The Mac's readerHtml (src/main/reader.ts), sized for a phone.
    static func html(_ a: Article, dark: Bool, font: ThemeFont) -> String {
        let ink = dark ? "#eef0f2" : "#1a1d21"
        let muted = dark ? "#9aa1ab" : "#6b665e"
        let bg = dark ? "#15181c" : "#f8f9fa"
        let accent = dark ? "#e8846c" : "#b4432a"
        let face = switch font {
        case .system: "-apple-system, system-ui, sans-serif"
        case .rounded: "ui-rounded, -apple-system, system-ui, sans-serif"
        case .mono: "ui-monospace, Menlo, monospace"
        }
        let meta = [a.byline, a.siteName].compactMap { $0 }.map(escape).joined(separator: " · ")
        return """
        <!doctype html><html><head><meta charset="utf-8">
        <meta name="viewport" content="width=device-width, initial-scale=1">
        <meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src https: data:; style-src 'unsafe-inline'; media-src https:">
        <title>\(escape(a.title))</title>
        <style>
          html { background: \(bg); color: \(ink); -webkit-text-size-adjust: 100%; }
          body { font: 19px/1.6 Georgia, "Iowan Old Style", serif; max-width: 38rem; margin: 0 auto; padding: 24px 20px 64px; overflow-wrap: break-word; }
          h1 { font: 700 28px/1.2 \(face); letter-spacing: -0.01em; margin: 0 0 8px; }
          .meta { font: 14px/1.4 \(face); color: \(muted); margin-bottom: 28px; }
          h2, h3, h4 { font-family: \(face); line-height: 1.3; margin-top: 1.6em; }
          a { color: \(accent); }
          img, video, figure { max-width: 100%; height: auto; }
          figure { margin: 1.2em 0; }
          figcaption { font: 14px/1.4 \(face); color: \(muted); }
          pre, code { font: 15px/1.5 ui-monospace, Menlo, monospace; white-space: pre-wrap; }
          blockquote { margin: 1.2em 0; padding-left: 1em; border-left: 3px solid \(muted); color: \(muted); }
          table { border-collapse: collapse; display: block; overflow-x: auto; } td, th { border: 1px solid \(muted); padding: 4px 8px; }
        </style></head><body>
        <h1>\(escape(a.title))</h1>
        \(meta.isEmpty ? "" : "<p class=\"meta\">\(meta)</p>")
        \(a.content)
        </body></html>
        """
    }
}

private struct ReaderWeb: UIViewRepresentable {
    let html: String
    let base: URL
    let rules: [WKContentRuleList]
    let openLink: (URL) -> Void

    func makeCoordinator() -> Coordinator { Coordinator(openLink: openLink) }

    func makeUIView(context: Context) -> WKWebView {
        let config = WKWebViewConfiguration()
        config.websiteDataStore = .nonPersistent()
        config.defaultWebpagePreferences.allowsContentJavaScript = false
        rules.forEach(config.userContentController.add)
        let view = WKWebView(frame: .zero, configuration: config)
        view.navigationDelegate = context.coordinator
        view.isOpaque = false
        view.backgroundColor = .clear
        view.isFindInteractionEnabled = true
        // The page's address as the base, so its relative image links load.
        view.loadHTMLString(html, baseURL: base)
        return view
    }

    func updateUIView(_ view: WKWebView, context: Context) {}

    final class Coordinator: NSObject, WKNavigationDelegate {
        let openLink: (URL) -> Void
        init(openLink: @escaping (URL) -> Void) { self.openLink = openLink }

        func webView(_ webView: WKWebView, decidePolicyFor action: WKNavigationAction) async -> WKNavigationActionPolicy {
            // Only the article itself loads here; a tapped link becomes a tab.
            if action.navigationType == .other, action.targetFrame?.isMainFrame != false, webView.url == nil || action.request.url == webView.url { return .allow }
            if action.navigationType == .linkActivated, let url = action.request.url, isNavigable(url.absoluteString) {
                await MainActor.run { openLink(url) }
            }
            return .cancel
        }
    }
}
