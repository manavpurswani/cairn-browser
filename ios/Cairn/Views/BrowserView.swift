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
    @FocusState private var typing: Bool

    var body: some View {
        let space = store.space(open.spaceID) ?? store.currentSpace
        let account = store.library.account(of: space)
        let session = store.sessions.session(key: open.sessionKey(account: account), url: open.url, account: account, zoom: space.textSize)
        let tint = store.tint(of: space)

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
            Toolbar(space: space, tint: tint, session: session, editing: $editing, text: $text, typing: $typing)
        }
        .sheet(isPresented: Binding(get: { session.popup != nil }, set: { if !$0 { session.popup = nil } })) {
            if let popup = session.popup { PopupView(popup: popup) { session.popup = nil } }
        }
        .background(Palette.chrome(tint).ignoresSafeArea())
        .onAppear {
            guard open.kind == .phone else { return }
            let tabID = open.tabID, spaceID = open.spaceID, owner = store
            session.onChange = { [weak owner] url, title in owner?.update(tabID: tabID, in: spaceID, url: url?.absoluteString, title: title) }
        }
    }
}

private struct Toolbar: View {
    @Environment(AppStore.self) private var store
    let space: Space
    let tint: UIColor
    let session: TabSession
    @Binding var editing: Bool
    @Binding var text: String
    var typing: FocusState<Bool>.Binding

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
                    .background(RoundedRectangle(cornerRadius: 12, style: .continuous).fill(Color.surface))
                    .overlay(RoundedRectangle(cornerRadius: 12, style: .continuous).strokeBorder(Color(tint), lineWidth: 1.5))
                Button("Cancel") { editing = false }
                    .foregroundStyle(Color.ink)
                    .frame(minWidth: 64, minHeight: 44)
            } else {
                Button { store.openTab = nil } label: {
                    SpaceBadge(space: space, tint: tint, size: 30).frame(width: 44, height: 44)
                }
                .accessibilityLabel("Back to \(space.name)")
                ToolButton(icon: "chevron.left", label: "Back", enabled: session.canGoBack) { session.webView.goBack() }
                ToolButton(icon: "chevron.right", label: "Forward", enabled: session.canGoForward) { session.webView.goForward() }
                Button {
                    text = session.url?.absoluteString ?? ""
                    editing = true
                    typing.wrappedValue = true
                } label: {
                    HStack(spacing: 5) {
                        if session.url?.scheme == "https" {
                            Image(systemName: "lock.fill").font(.caption2).foregroundStyle(Palette.secondaryInk())
                        }
                        Text(session.url?.host()?.replacingOccurrences(of: "www.", with: "", options: .anchored) ?? "Loading")
                            .font(.subheadline.weight(.medium))
                            .foregroundStyle(Color.ink)
                            .lineLimit(1)
                    }
                    .frame(maxWidth: .infinity, minHeight: 44)
                    .background(RoundedRectangle(cornerRadius: 12, style: .continuous).fill(Color.surface))
                }
                .accessibilityLabel("Address: \(session.url?.host() ?? "loading"). Edit")
                if let url = session.url {
                    ShareLink(item: url) {
                        Image(systemName: "square.and.arrow.up").font(.body.weight(.medium)).frame(width: 44, height: 44)
                    }
                    .foregroundStyle(Color.ink)
                    .accessibilityLabel("Share")
                }
                ToolButton(icon: session.loading ? "xmark" : "arrow.clockwise", label: session.loading ? "Stop" : "Reload", enabled: true) {
                    session.loading ? session.webView.stopLoading() : session.reload()
                }
            }
        }
        .padding(.horizontal, 6)
        .padding(.vertical, 6)
    }
}

/// A window the page opened, like a sign-in pop-up. It closes itself when the page is done with it.
private struct PopupView: View {
    let popup: TabSession
    let done: () -> Void

    var body: some View {
        NavigationStack {
            WebViewHost(webView: popup.webView)
                .ignoresSafeArea(edges: .bottom)
                .navigationTitle(popup.url?.host() ?? "")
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
