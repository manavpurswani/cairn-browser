import CairnKit
import SwiftUI
import WebKit

/// An open page, with the toolbar at the bottom where a thumb reaches it.
struct BrowserView: View {
    @Environment(AppStore.self) private var store
    @Environment(\.accessibilityReduceMotion) private var reduceMotion
    let open: OpenTab
    @State private var editing = false
    @State private var text = ""
    @State private var article: Article?
    @State private var noArticle = false
    @FocusState private var typing: Bool

    var body: some View {
        let space = store.space(open.spaceID) ?? store.currentSpace
        let account = store.library.account(of: space)
        let isPrivate = open.kind == .privateTab
        let session = store.sessions.session(key: open.sessionKey(account: account), url: open.url, account: account, spaceID: space.id, isPrivate: isPrivate)
        let tint = isPrivate ? Palette.privateTint : store.tint(of: space)

        VStack(spacing: 0) {
            ZStack(alignment: .top) {
                WebViewHost(webView: session.webView)
                    .ignoresSafeArea(edges: .top)
                if session.loading {
                    // Grows from the left with scaleX: a transform, so nothing reflows while it moves.
                    Rectangle()
                        .fill(Color(tint))
                        .frame(height: 2)
                        .scaleEffect(x: max(0.05, session.progress), y: 1, anchor: .leading)
                        .animation(reduceMotion ? nil : .easeOut(duration: 0.2), value: session.progress)
                        .accessibilityHidden(true)
                }
                if let failure = session.failure {
                    LoadFailure(message: failure, host: session.url?.host() ?? URL(string: open.url)?.host(), tint: tint) { session.reload() }
                }
            }
            if let download = session.download {
                DownloadBar(download: download, tint: tint) { session.download = nil }
            }
            if editing {
                AddressSuggestions(text: text, tint: tint) { address in
                    session.load(address)
                    editing = false
                }
            }
            Toolbar(space: space, tint: tint, session: session, isPrivate: isPrivate, editing: $editing, text: $text, typing: $typing) {
                Task {
                    if let a = await session.article() { article = a } else { noArticle = true }
                }
            }
        }
        .sheet(isPresented: Binding(get: { session.popup != nil }, set: { if !$0 { session.popup = nil } })) {
            if let popup = session.popup { PopupView(popup: popup) { session.popup = nil } }
        }
        .sheet(item: $article) { a in
            ReaderView(article: a, font: store.setup.font, rules: store.sessions.rules) { url in
                article = nil
                store.addTab(url.absoluteString, in: space.id, isPrivate: isPrivate)
            }
        }
        .alert("No article on this page", isPresented: $noArticle) {
            Button("OK", role: .cancel) {}
        } message: {
            Text("Reader shows articles: pages with a few paragraphs of text.")
        }
        .background(Palette.chrome(tint).ignoresSafeArea())
        .background { Shortcuts(session: session, open: open, editing: $editing, text: $text, typing: $typing) }
        .onAppear {
            guard open.kind == .phone || isPrivate else { return }
            let tabID = open.tabID, spaceID = open.spaceID, owner = store
            session.onChange = { [weak owner] url, title in owner?.update(tabID: tabID, in: spaceID, url: url?.absoluteString, title: title) }
        }
    }
}

/// Hardware keyboard shortcuts, as on the Mac where they mean the same thing. Not animated.
private struct Shortcuts: View {
    @Environment(AppStore.self) private var store
    let session: TabSession
    let open: OpenTab
    @Binding var editing: Bool
    @Binding var text: String
    var typing: FocusState<Bool>.Binding

    var body: some View {
        Group {
            Button("Edit Address") { text = session.url?.absoluteString ?? ""; editing = true; typing.wrappedValue = true }.keyboardShortcut("l")
            Button("New Tab") { store.openTab = nil; store.focusAddress = true }.keyboardShortcut("t")
            Button("Close Tab") { closeTab() }.keyboardShortcut("w")
            Button("Reload") { session.reload() }.keyboardShortcut("r")
            Button("Back") { session.webView.goBack() }.keyboardShortcut("[")
            Button("Forward") { session.webView.goForward() }.keyboardShortcut("]")
            Button("Find on Page") { session.find() }.keyboardShortcut("f")
            Button("Bigger Text") { session.stepText(1) }.keyboardShortcut("+")
            Button("Smaller Text") { session.stepText(-1) }.keyboardShortcut("-")
            Button("Default Text Size") { session.stepText(nil) }.keyboardShortcut("0")
        }
        .frame(width: 0, height: 0)
        .opacity(0)
        .accessibilityHidden(true)
    }

    private func closeTab() {
        if let tab = (store.tabs(in: open.spaceID) + store.privateTabs(in: open.spaceID)).first(where: { $0.id == open.tabID }) {
            store.close(tab, in: open.spaceID)
        } else {
            store.openTab = nil
        }
    }
}

private struct Toolbar: View {
    @Environment(AppStore.self) private var store
    let space: Space
    let tint: UIColor
    let session: TabSession
    let isPrivate: Bool
    @Binding var editing: Bool
    @Binding var text: String
    var typing: FocusState<Bool>.Binding
    let reader: () -> Void

    var body: some View {
        HStack(spacing: 2) {
            if editing {
                TextField("Search \(store.setup.search.engine.label) or type an address", text: $text)
                    .focused(typing)
                    .keyboardType(.webSearch)
                    .textInputAutocapitalization(.never)
                    .autocorrectionDisabled()
                    .submitLabel(.go)
                    .onSubmit {
                        session.load(resolveInput(text, search: store.setup.search))
                        editing = false
                    }
                    .padding(.horizontal, 14)
                    .frame(minHeight: 44)
                    .background(RoundedRectangle(cornerRadius: Palette.corner(12), style: .continuous).fill(Color.surface))
                    .overlay(RoundedRectangle(cornerRadius: Palette.corner(12), style: .continuous).strokeBorder(Color(tint), lineWidth: 1.5))
                Button("Cancel") { editing = false }
                    .foregroundStyle(Color.ink)
                    .frame(minWidth: 64, minHeight: 44)
                    .keyboardShortcut(.cancelAction)
            } else {
                Button { store.openTab = nil } label: {
                    Group {
                        if isPrivate {
                            Image(systemName: "eyeglasses")
                                .font(.system(size: 15, weight: .semibold))
                                .foregroundStyle(Palette.tintInk(tint))
                                .frame(width: 30, height: 30)
                                .background(RoundedRectangle(cornerRadius: 9, style: .continuous).fill(Palette.ground(tint)))
                        } else {
                            SpaceBadge(space: space, tint: tint, size: 30)
                        }
                    }
                    .frame(width: 44, height: 44)
                }
                .accessibilityLabel(isPrivate ? "Back to \(space.name). This is a private tab" : "Back to \(space.name)")
                ToolButton(icon: "chevron.left", label: "Back", enabled: session.canGoBack) { session.webView.goBack() }
                ToolButton(icon: "chevron.right", label: "Forward", enabled: session.canGoForward) { session.webView.goForward() }
                HStack(spacing: 0) {
                    Button {
                        text = session.url?.absoluteString ?? ""
                        editing = true
                        typing.wrappedValue = true
                    } label: {
                        HStack(spacing: 5) {
                            if session.url?.scheme == "https" {
                                Image(systemName: "lock.fill").font(.caption2).foregroundStyle(Palette.secondaryInk())
                            } else if session.url?.scheme == "http" {
                                Text("Not secure").font(.caption.weight(.semibold)).foregroundStyle(Palette.secondaryInk())
                            }
                            Text(session.url?.host()?.replacingOccurrences(of: "www.", with: "", options: .anchored) ?? String(localized: "Loading"))
                                .font(.subheadline.weight(.medium))
                                .foregroundStyle(Color.ink)
                                .lineLimit(1)
                        }
                        .padding(.leading, 12)
                        .frame(maxWidth: .infinity, minHeight: 44)
                    }
                    .accessibilityLabel(session.url?.host().map { session.url?.scheme == "http" ? String(localized: "Address: \($0), not secure. Edit") : String(localized: "Address: \($0). Edit") } ?? String(localized: "Loading"))
                    Button { session.loading ? session.webView.stopLoading() : session.reload() } label: {
                        Image(systemName: session.loading ? "xmark" : "arrow.clockwise")
                            .font(.footnote.weight(.semibold))
                            .foregroundStyle(Palette.secondaryInk())
                            .frame(width: 36, height: 44)
                    }
                    .accessibilityLabel(session.loading ? "Stop" : "Reload")
                }
                .background(RoundedRectangle(cornerRadius: Palette.corner(12), style: .continuous).fill(Color.surface))
                PageMenu(session: session, reader: reader)
            }
        }
        .padding(.horizontal, 6)
        .padding(.vertical, 6)
    }
}

/// Everything else you can do with the page, one tap away.
private struct PageMenu: View {
    @Environment(AppStore.self) private var store
    let session: TabSession
    let reader: () -> Void

    var body: some View {
        Menu {
            if let url = session.url {
                ShareLink(item: url) { Label("Share", systemImage: "square.and.arrow.up") }
                Button { UIPasteboard.general.url = url } label: { Label("Copy Link", systemImage: "link") }
            }
            Button(action: reader) { Label("Reader", systemImage: "doc.plaintext") }
            Button { session.find() } label: { Label("Find on Page", systemImage: "text.magnifyingglass") }
            Menu {
                Button("APA") { cite(apa: true) }
                Button("MLA") { cite(apa: false) }
            } label: { Label("Copy Citation", systemImage: "quote.opening") }
            ControlGroup {
                Button { session.stepText(-1) } label: { Label("Smaller Text", systemImage: "textformat.size.smaller") }
                Button { session.stepText(nil) } label: { Text("\(Int((session.textZoom ?? session.webView.pageZoom) * 100))%") }
                Button { session.stepText(1) } label: { Label("Bigger Text", systemImage: "textformat.size.larger") }
            }
            if store.setup.blockAds, let host = session.url?.host() {
                if store.setup.allowsAds(host: host) {
                    Label("Ads allowed here by your Setup", systemImage: "shield.slash")
                } else {
                    let blocking = !store.allowsAds(host: host)
                    Button { store.setBlocking(!blocking, for: session) } label: {
                        blocking ? Label("Turn Off Blocking on This Site", systemImage: "shield.slash") : Label("Block Ads on This Site", systemImage: "shield")
                    }
                }
            }
            Button { session.setDesktop(!session.desktop) } label: {
                session.desktop ? Label("Request Mobile Site", systemImage: "iphone") : Label("Request Desktop Site", systemImage: "desktopcomputer")
            }
        } label: {
            Image(systemName: "ellipsis.circle").font(.body.weight(.medium)).frame(width: 44, height: 44)
        }
        .foregroundStyle(Color.ink)
        .accessibilityLabel("Page actions")
    }

    private func cite(apa: Bool) {
        Task {
            guard let meta = await session.pageMeta() else {
                store.show(String(localized: "This page can't be cited yet. Try again once it has loaded."))
                return
            }
            UIPasteboard.general.string = apa ? Cite.apa(meta) : Cite.mla(meta, accessed: .now)
            store.show(apa ? String(localized: "APA citation copied") : String(localized: "MLA citation copied"))
        }
    }
}

/// What the address bar offers while you type: pages you've been to, then the search
/// engine's suggestions when the Setup asks for them.
struct AddressSuggestions: View {
    @Environment(AppStore.self) private var store
    let text: String
    let tint: UIColor
    let pick: (String) -> Void
    @State private var web: [String] = []

    var body: some View {
        let typed = text.jsTrimmed
        let pages = typed.isEmpty ? [] : store.historyMatches(typed)
        VStack(spacing: 0) {
            ForEach(pages, id: \.url) { v in
                SuggestionRow(icon: "clock.arrow.circlepath", title: v.title.isEmpty ? v.url : v.title, subtitle: URL(string: v.url)?.host()) { pick(v.url) }
            }
            ForEach(web, id: \.self) { s in
                SuggestionRow(icon: "magnifyingglass", title: s, subtitle: nil) { pick(store.setup.search.url(for: s)) }
            }
        }
        .background(Color.surface)
        .task(id: typed) {
            // A short pause, so a request isn't sent for every letter.
            try? await Task.sleep(for: .milliseconds(180))
            guard !Task.isCancelled else { return }
            web = typed.isEmpty ? [] : await store.webSuggestions(typed)
        }
    }
}

private struct SuggestionRow: View {
    let icon: String
    let title: String
    let subtitle: String?
    let action: () -> Void

    var body: some View {
        Button(action: action) {
            HStack(spacing: 12) {
                Image(systemName: icon).font(.footnote).foregroundStyle(Palette.secondaryInk()).frame(width: 22).accessibilityHidden(true)
                VStack(alignment: .leading, spacing: 1) {
                    Text(title).font(.callout).foregroundStyle(Color.ink).lineLimit(1)
                    if let subtitle { Text(subtitle).font(.caption).foregroundStyle(Palette.secondaryInk()).lineLimit(1) }
                }
                Spacer(minLength: 0)
            }
            .padding(.horizontal, 16)
            .frame(minHeight: 48)
            .contentShape(Rectangle())
        }
        .buttonStyle(RowPress())
        .overlay(alignment: .bottom) { Rectangle().fill(Palette.line()).frame(height: 0.5).padding(.leading, 50) }
    }
}

/// A window the page opened, like a sign-in pop-up. It closes itself when the page is done with it.
private struct PopupView: View {
    let popup: TabSession
    let done: () -> Void

    /// A pop-up has no address bar: its title says whose site it is, and when it isn't secure.
    private var site: String {
        guard let url = popup.url, let host = url.host() else { return "" }
        return url.scheme == "https" ? host : String(localized: "Not secure: \(host)")
    }

    var body: some View {
        NavigationStack {
            WebViewHost(webView: popup.webView)
                .ignoresSafeArea(edges: .bottom)
                .navigationTitle(site)
                .navigationBarTitleDisplayMode(.inline)
                .toolbar { ToolbarItem(placement: .confirmationAction) { Button("Done", action: done) } }
        }
        .onChange(of: popup.closed) { _, closed in if closed { done() } }
    }
}

private struct DownloadBar: View {
    let download: TabSession.Download
    let tint: UIColor
    let dismiss: () -> Void

    var body: some View {
        HStack(spacing: 10) {
            Image(systemName: download.failed ? "exclamationmark.triangle" : "arrow.down.circle")
                .foregroundStyle(Palette.tintInk(tint))
                .accessibilityHidden(true)
            VStack(alignment: .leading, spacing: 1) {
                Text(download.name).font(.subheadline.weight(.medium)).foregroundStyle(Color.ink).lineLimit(1)
                Text(download.failed ? "Download failed" : download.file == nil ? "Downloading…" : "Downloaded")
                    .font(.caption).foregroundStyle(Palette.secondaryInk())
            }
            Spacer(minLength: 0)
            if let file = download.file {
                ShareLink(item: file) { Text("Save or share").font(.subheadline.weight(.semibold)) }
                    .foregroundStyle(Palette.tintInk(tint))
            }
            Button(action: dismiss) {
                Image(systemName: "xmark").font(.footnote.weight(.semibold)).frame(width: 44, height: 44)
            }
            .foregroundStyle(Palette.secondaryInk())
            .accessibilityLabel("Dismiss")
        }
        .padding(.leading, 14)
        .background(Palette.ground(tint))
    }
}

private struct ToolButton: View {
    let icon: String
    let label: String
    let enabled: Bool
    let action: () -> Void

    var body: some View {
        Button(action: action) {
            Image(systemName: icon).font(.body.weight(.medium)).frame(width: 44, height: 44)
        }
        .foregroundStyle(enabled ? Color.ink : Palette.secondaryInk().opacity(0.5))
        .disabled(!enabled)
        .accessibilityLabel(label)
    }
}

private struct LoadFailure: View {
    let message: String
    let host: String?
    let tint: UIColor
    let retry: () -> Void

    var body: some View {
        VStack(alignment: .leading, spacing: 12) {
            Text(host.map { "\($0) didn't load" } ?? "The page didn't load")
                .font(.headline)
                .foregroundStyle(Color.ink)
            Text(message)
                .font(.callout)
                .foregroundStyle(Palette.secondaryInk())
                .fixedSize(horizontal: false, vertical: true)
            Button("Try again", action: retry)
                .buttonStyle(PrimaryButton(tint: tint))
        }
        .padding(20)
        .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .center)
        .background(Color.stone)
    }
}

/// Hosts the session's web view, which outlives this screen so the page stays as you left it.
struct WebViewHost: UIViewRepresentable {
    let webView: WKWebView

    func makeUIView(context: Context) -> UIView {
        let container = UIView()
        attach(to: container)
        return container
    }

    func updateUIView(_ container: UIView, context: Context) {
        if webView.superview !== container { attach(to: container) }
    }

    private func attach(to container: UIView) {
        container.subviews.forEach { $0.removeFromSuperview() }
        webView.removeFromSuperview()
        webView.translatesAutoresizingMaskIntoConstraints = false
        container.addSubview(webView)
        NSLayoutConstraint.activate([
            webView.leadingAnchor.constraint(equalTo: container.leadingAnchor),
            webView.trailingAnchor.constraint(equalTo: container.trailingAnchor),
            webView.topAnchor.constraint(equalTo: container.topAnchor),
            webView.bottomAnchor.constraint(equalTo: container.bottomAnchor),
        ])
    }
}
