import CairnKit
import SwiftUI

/// Your spaces, side by side: swipe between them, or tap one in the strip at the bottom.
struct SpacesView: View {
    @Environment(AppStore.self) private var store
    @Environment(\.accessibilityReduceMotion) private var reduceMotion
    @State private var settings = false

    var body: some View {
        @Bindable var store = store
        let tint = store.tint(of: store.currentSpace)
        VStack(spacing: 0) {
            if let problem = store.problem {
                Notice(text: problem, tint: tint)
            }
            TabView(selection: $store.spaceID) {
                ForEach(store.library.spaces) { space in
                    SpaceHome(space: space, settings: $settings).tag(space.id)
                }
            }
            .tabViewStyle(.page(indexDisplayMode: .never))
            BottomBar()
        }
        .background(Palette.chrome(tint).ignoresSafeArea())
        .animation(Motion.quick(reduceMotion), value: store.spaceID)
        .sheet(isPresented: $settings) { SettingsView() }
    }
}

private struct Notice: View {
    let text: String
    let tint: UIColor
    var body: some View {
        Text(text)
            .font(.footnote)
            .foregroundStyle(Palette.tintInk(tint))
            .frame(maxWidth: .infinity, alignment: .leading)
            .padding(.horizontal, 16)
            .padding(.vertical, 10)
            .background(Palette.ground(tint))
    }
}

/// One space: its favorites, pinned tabs and folders from the Mac, and this phone's own tabs.
struct SpaceHome: View {
    @Environment(AppStore.self) private var store
    let space: Space
    @Binding var settings: Bool

    var body: some View {
        let tint = store.tint(of: space)
        let account = store.library.account(of: space)
        let phoneTabs = store.tabs(in: space.id)
        ScrollView {
            VStack(alignment: .leading, spacing: 26) {
                HStack(spacing: 12) {
                    SpaceBadge(space: space, tint: tint, size: 44)
                    VStack(alignment: .leading, spacing: 2) {
                        Text(space.name)
                            .font(.title2.weight(.bold))
                            .foregroundStyle(Color.ink)
                            .lineLimit(1)
                        if store.library.accounts.count > 1 {
                            Text("Logins: \(account.name)")
                                .font(.footnote)
                                .foregroundStyle(Palette.secondaryInk())
                        }
                    }
                    Spacer()
                    Button { settings = true } label: {
                        Image(systemName: "gearshape")
                            .font(.body.weight(.medium))
                            .frame(width: 44, height: 44)
                            .foregroundStyle(Color.ink)
                    }
                    .accessibilityLabel("Settings")
                }

                if store.source == .mac, let email = account.email, signedIn == false {
                    SignInCard(account: account, email: email, tint: tint) {
                        store.addTab(googleSignIn(email), in: space.id)
                    }
                }

                if !store.library.favorites.isEmpty {
                    Favorites(ids: store.library.favorites, tint: tint)
                }

                if !store.library.sent.isEmpty {
                    SpaceSection(title: "Sent from your computer") {
                        Card {
                            ForEach(store.library.sent) { sent in
                                Row(title: sent.title.isEmpty ? (URL(string: sent.url)?.host() ?? sent.url) : sent.title, subtitle: URL(string: sent.url)?.host(), favicon: nil, tint: tint, depth: 0) {
                                    store.addTab(sent.url, in: space.id)
                                } trailing: { EmptyView() }
                            }
                        }
                    }
                }

                SpaceSection(title: "Pinned") {
                    if space.pinned.isEmpty {
                        Empty(text: store.source == .mac
                              ? "Nothing pinned in \(space.name). Tabs you pin here on your Mac show up on the phone."
                              : "Pinned tabs come from Cairn on your Mac. Connect it in Settings to see them here.")
                    } else {
                        Card {
                            ForEach(space.pinned, id: \.self) { id in ItemRow(id: id, tint: tint, depth: 0) }
                        }
                    }
                }

                SpaceSection(title: "On this phone", action: phoneTabs.isEmpty ? nil : ("Close all", { store.closeAll(in: space.id) })) {
                    if phoneTabs.isEmpty {
                        Empty(text: "Pages you open from the address bar stay here, on this phone only.")
                    } else {
                        Card {
                            ForEach(phoneTabs) { tab in
                                Row(title: tab.title.isEmpty ? (URL(string: tab.url)?.host() ?? tab.url) : tab.title, subtitle: URL(string: tab.url)?.host(), favicon: nil, tint: tint, depth: 0) {
                                    store.open(tab)
                                } trailing: {
                                    Button { store.close(tab, in: space.id) } label: {
                                        Image(systemName: "xmark")
                                            .font(.footnote.weight(.semibold))
                                            .frame(width: 44, height: 44)
                                            .foregroundStyle(Palette.secondaryInk())
                                    }
                                    .accessibilityLabel(tab.title.isEmpty ? "Close tab" : "Close \(tab.title)")
                                }
                            }
                        }
                    }
                }

                let privateTabs = store.privateTabs(in: space.id)
                if !privateTabs.isEmpty {
                    SpaceSection(title: "Private", action: ("Close all", { store.closeAllPrivate() })) {
                        Card {
                            ForEach(privateTabs) { tab in
                                Row(title: tab.title.isEmpty ? (URL(string: tab.url)?.host() ?? tab.url) : tab.title, subtitle: URL(string: tab.url)?.host(), favicon: nil, tint: Palette.privateTint, depth: 0) {
                                    store.open(tab, isPrivate: true)
                                } trailing: {
                                    Button { store.close(tab, in: space.id) } label: {
                                        Image(systemName: "xmark")
                                            .font(.footnote.weight(.semibold))
                                            .frame(width: 44, height: 44)
                                            .foregroundStyle(Palette.secondaryInk())
                                    }
                                    .accessibilityLabel("Close private tab \(tab.title)")
                                }
                            }
                        }
                        Text("Private tabs keep no history or cookies, and close when Cairn quits.")
                            .font(.footnote)
                            .foregroundStyle(Palette.secondaryInk())
                            .padding(.horizontal, 4)
                    }
                }

                if !store.archive.isEmpty {
                    Button { showArchive = true } label: {
                        Label(store.archive.count == 1 ? "1 archived tab" : "\(store.archive.count) archived tabs", systemImage: "archivebox")
                            .font(.subheadline.weight(.medium))
                            .foregroundStyle(Color.ink)
                            .frame(minHeight: 44)
                            .padding(.horizontal, 4)
                    }
                }
            }
            .padding(.horizontal, 16)
            .padding(.top, 8)
            .padding(.bottom, 24)
        }
        .scrollIndicators(.hidden)
        .sheet(isPresented: $showArchive) { ArchiveView() }
        .refreshable { await store.refresh() }
        // Checked again whenever a page closes, since that's where signing in happens.
        .task(id: "\(account.id)|\(store.openTab == nil)") {
            if store.openTab == nil { signedIn = await store.sessions.hasCookies(account) }
        }
    }

    @State private var signedIn: Bool?
    @State private var showArchive = false
}

/// Phone tabs that went unused for longer than the Setup's archiveAfterHours.
private struct ArchiveView: View {
    @Environment(AppStore.self) private var store
    @Environment(\.dismiss) private var dismiss

    var body: some View {
        NavigationStack {
            List {
                ForEach(store.archive) { item in
                    Button {
                        dismiss()
                        store.reopen(item)
                    } label: {
                        VStack(alignment: .leading, spacing: 2) {
                            Text(item.title.isEmpty ? item.url : item.title).foregroundStyle(Color.ink).lineLimit(1)
                            Text("\(URL(string: item.url)?.host() ?? "") · \(item.spaceName) · \(item.archivedAt.formatted(.relative(presentation: .named)))")
                                .font(.caption)
                                .foregroundStyle(Palette.secondaryInk())
                                .lineLimit(1)
                        }
                    }
                }
            }
            .navigationTitle("Archived tabs")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .confirmationAction) { Button("Done") { dismiss() } }
                ToolbarItem(placement: .destructiveAction) {
                    Button("Clear", role: .destructive) { store.clearArchive(); dismiss() }
                }
            }
            .overlay {
                if store.archive.isEmpty { Text("Nothing archived").foregroundStyle(Palette.secondaryInk()) }
            }
        }
    }
}

/// Google's sign-in page with the Mac's account filled in.
func googleSignIn(_ email: String) -> String {
    "https://accounts.google.com/ServiceLogin?Email=\(encodeURIComponent(email))&continue=\(encodeURIComponent("https://myaccount.google.com/"))"
}

/// A space whose login hasn't been used on this phone yet: the Mac knows the account, the phone doesn't have its cookies.
private struct SignInCard: View {
    let account: Account
    let email: String
    let tint: UIColor
    let signIn: () -> Void

    var body: some View {
        VStack(alignment: .leading, spacing: 10) {
            Text("Not signed in on this phone yet")
                .font(.subheadline.weight(.semibold))
                .foregroundStyle(Palette.tintInk(tint))
            Text("On your Mac, this space is signed in as \(email). Sign in once on the phone and it stays signed in here too.")
                .font(.callout)
                .foregroundStyle(Color.ink)
                .fixedSize(horizontal: false, vertical: true)
            Button("Sign in as \(email)", action: signIn)
                .buttonStyle(PrimaryButton(tint: tint))
        }
        .padding(16)
        .frame(maxWidth: .infinity, alignment: .leading)
        .background(RoundedRectangle(cornerRadius: Palette.corner(14), style: .continuous).fill(Palette.ground(tint)))
    }
}

struct SpaceBadge: View {
    let space: Space
    let tint: UIColor
    let size: CGFloat

    var body: some View {
        Text(space.badge)
            .font(.system(size: size * 0.46, weight: .semibold))
            .foregroundStyle(Palette.tintInk(tint))
            .frame(width: size, height: size)
            .background(RoundedRectangle(cornerRadius: size * 0.3, style: .continuous).fill(Palette.ground(tint)))
            .accessibilityHidden(true)
    }
}

private struct SpaceSection<Content: View>: View {
    let title: LocalizedStringKey
    var action: (LocalizedStringKey, () -> Void)?
    @ViewBuilder let content: Content

    var body: some View {
        VStack(alignment: .leading, spacing: 8) {
            HStack {
                Text(title)
                    .font(.footnote.weight(.semibold))
                    .foregroundStyle(Palette.secondaryInk())
                    .accessibilityAddTraits(.isHeader)
                Spacer()
                if let action {
                    Button(action.0, action: action.1)
                        .font(.footnote.weight(.medium))
                        .foregroundStyle(Color.ink)
                }
            }
            .padding(.horizontal, 4)
            content
        }
    }
}

private struct Card<Content: View>: View {
    @ViewBuilder let content: Content
    var body: some View {
        // Every row draws a divider under itself; pulling the card up by one point hides the last one.
        VStack(spacing: 0) { content }
            .padding(.bottom, -1)
            .background(RoundedRectangle(cornerRadius: Palette.corner(14), style: .continuous).fill(Color.surface))
            .clipShape(RoundedRectangle(cornerRadius: Palette.corner(14), style: .continuous))
    }
}

private struct Empty: View {
    let text: LocalizedStringKey
    var body: some View {
        Text(text)
            .font(.callout)
            .foregroundStyle(Palette.secondaryInk())
            .frame(maxWidth: .infinity, alignment: .leading)
            .padding(16)
            .background(RoundedRectangle(cornerRadius: Palette.corner(14), style: .continuous).strokeBorder(Palette.line(), style: StrokeStyle(lineWidth: 1, dash: [4, 4])))
            .fixedSize(horizontal: false, vertical: true)
    }
}

/// A pinned tab, or a folder you can open to see what's in it.
private struct ItemRow: View {
    @Environment(AppStore.self) private var store
    let id: String
    let tint: UIColor
    let depth: Int
    @State private var open: Bool?

    var body: some View {
        if let tab = store.library.tab(id) {
            Row(title: tab.label, subtitle: URL(string: tab.url)?.host(), favicon: tab.favicon, tint: tint, depth: depth) {
                store.open(tab, kind: .pinned)
            } trailing: { EmptyView() }
        } else if let folder = store.library.folder(id), depth < 8 {
            let expanded = open ?? folder.open
            Row(title: folder.name, subtitle: tabCount(store.library.tabs(in: folder.children).count), folder: true, expanded: expanded, tint: tint, depth: depth) {
                open = !expanded
            } trailing: { EmptyView() }
            if expanded {
                ForEach(folder.children, id: \.self) { child in ItemRow(id: child, tint: tint, depth: depth + 1) }
            }
        }
    }
}

private struct Row<Trailing: View>: View {
    let title: String
    let subtitle: String?
    var favicon: String?
    var folder = false
    var expanded = false
    let tint: UIColor
    let depth: Int
    let action: () -> Void
    @ViewBuilder let trailing: Trailing

    var body: some View {
        HStack(spacing: 0) {
            Button(action: action) {
                HStack(spacing: 12) {
                    if folder {
                        Image(systemName: expanded ? "folder.fill" : "folder")
                            .font(.body)
                            .foregroundStyle(Palette.tintInk(tint))
                            .frame(width: 28, height: 28)
                    } else {
                        Favicon(url: favicon, title: title, tint: tint, size: 28)
                    }
                    VStack(alignment: .leading, spacing: 1) {
                        Text(title)
                            .font(.body)
                            .foregroundStyle(Color.ink)
                            .lineLimit(1)
                        if let subtitle {
                            Text(subtitle)
                                .font(.caption)
                                .foregroundStyle(Palette.secondaryInk())
                                .lineLimit(1)
                        }
                    }
                    Spacer(minLength: 0)
                    if folder {
                        Image(systemName: "chevron.right")
                            .font(.footnote.weight(.semibold))
                            .foregroundStyle(Palette.secondaryInk())
                            .rotationEffect(.degrees(expanded ? 90 : 0))
                    }
                }
                .padding(.leading, 12 + CGFloat(depth) * 20)
                .padding(.trailing, 12)
                .frame(minHeight: 56)
                .contentShape(Rectangle())
            }
            .buttonStyle(RowPress())
            .accessibilityHint(folder ? (expanded ? "Closes the folder" : "Opens the folder") : "Opens the page")
            trailing
        }
        .overlay(alignment: .bottom) {
            Rectangle().fill(Palette.line()).frame(height: 0.5).padding(.leading, 52 + CGFloat(depth) * 20)
        }
    }
}

struct RowPress: ButtonStyle {
    func makeBody(configuration: Configuration) -> some View {
        configuration.label.background(configuration.isPressed ? Palette.line() : Color.clear)
    }
}

private struct Favorites: View {
    @Environment(AppStore.self) private var store
    let ids: [String]
    let tint: UIColor

    var body: some View {
        LazyVGrid(columns: Array(repeating: GridItem(.flexible(), spacing: 10), count: 4), spacing: 10) {
            ForEach(store.library.tabs(in: ids)) { tab in
                Button { store.open(tab, kind: .favorite) } label: {
                    VStack(spacing: 6) {
                        Favicon(url: tab.favicon, title: tab.label, tint: tint, size: 30)
                        Text(tab.label)
                            .font(.caption2)
                            .foregroundStyle(Color.ink)
                            .lineLimit(1)
                    }
                    .frame(maxWidth: .infinity, minHeight: 72)
                    .padding(.horizontal, 4)
                    .background(RoundedRectangle(cornerRadius: Palette.corner(14), style: .continuous).fill(Color.surface))
                }
                .buttonStyle(.plain)
                .accessibilityLabel(tab.label)
            }
        }
    }
}

/// The site's icon when the Mac stored one (https only); otherwise its first letter.
struct Favicon: View {
    let url: String?
    let title: String
    let tint: UIColor
    let size: CGFloat

    var body: some View {
        Group {
            if let url, url.hasPrefix("https://"), let u = URL(string: url) {
                AsyncImage(url: u) { phase in
                    if let image = phase.image { image.resizable().scaledToFit().padding(size * 0.14) } else { letter }
                }
            } else {
                letter
            }
        }
        .frame(width: size, height: size)
        .background(RoundedRectangle(cornerRadius: size * 0.28, style: .continuous).fill(Palette.ground(tint)))
        .accessibilityHidden(true)
    }

    private var letter: some View {
        Text(title.first.map { String($0).uppercased() } ?? "•")
            .font(.system(size: size * 0.48, weight: .semibold))
            .foregroundStyle(Palette.tintInk(tint))
    }
}

/// The spaces strip and the address bar.
private struct BottomBar: View {
    @Environment(AppStore.self) private var store
    @State private var text = ""
    @State private var isPrivate = false
    @FocusState private var typing: Bool

    var body: some View {
        let tint = isPrivate ? Palette.privateTint : store.tint(of: store.currentSpace)
        VStack(spacing: 10) {
            if typing && !text.jsTrimmed.isEmpty {
                AddressSuggestions(text: text, tint: tint) { address in
                    store.addTab(address, in: store.spaceID, routed: true, isPrivate: isPrivate)
                    done()
                }
                .clipShape(RoundedRectangle(cornerRadius: Palette.corner(14), style: .continuous))
                .padding(.horizontal, 12)
            }
            if store.library.spaces.count > 1 && !typing {
                ScrollView(.horizontal) {
                    HStack(spacing: 6) {
                        ForEach(store.library.spaces) { space in
                            let on = space.id == store.spaceID
                            Button { store.spaceID = space.id } label: {
                                SpaceBadge(space: space, tint: store.tint(of: space), size: 34)
                                    .opacity(on ? 1 : 0.55)
                                    .overlay {
                                        RoundedRectangle(cornerRadius: Palette.corner(11), style: .continuous)
                                            .strokeBorder(on ? Palette.tintInk(store.tint(of: space)) : .clear, lineWidth: 1.5)
                                    }
                                    .frame(width: 44, height: 44)
                            }
                            .accessibilityLabel(space.name)
                            .accessibilityAddTraits(on ? .isSelected : [])
                        }
                    }
                    .padding(.horizontal, 12)
                }
                .scrollIndicators(.hidden)
            }
            HStack(spacing: 8) {
                Image(systemName: "magnifyingglass")
                    .foregroundStyle(Palette.secondaryInk())
                    .accessibilityHidden(true)
                TextField(isPrivate ? "Private: search or type an address" : "Search \(store.setup.search.engine.label) or type an address", text: $text)
                    .focused($typing)
                    .keyboardType(.webSearch)
                    .textInputAutocapitalization(.never)
                    .autocorrectionDisabled()
                    .submitLabel(.go)
                    .onSubmit {
                        store.go(text, isPrivate: isPrivate)
                        done()
                    }
                if typing {
                    Button { isPrivate.toggle() } label: {
                        Image(systemName: "eyeglasses")
                            .font(.body.weight(isPrivate ? .bold : .regular))
                            .foregroundStyle(isPrivate ? Palette.tintInk(tint) : Palette.secondaryInk())
                            .frame(width: 40, height: 44)
                    }
                    .accessibilityLabel("Private tab")
                    .accessibilityAddTraits(isPrivate ? .isSelected : [])
                    Button("Cancel") { done() }
                        .font(.body)
                        .foregroundStyle(Color.ink)
                        .keyboardShortcut(.cancelAction)
                }
            }
            .padding(.horizontal, 14)
            .frame(minHeight: 48)
            .background(RoundedRectangle(cornerRadius: Palette.corner(14), style: .continuous).fill(Color.surface))
            .overlay(RoundedRectangle(cornerRadius: Palette.corner(14), style: .continuous).strokeBorder(typing ? Color(tint) : Palette.line(), lineWidth: typing ? 1.5 : 1))
            .padding(.horizontal, 12)
        }
        .padding(.top, 10)
        .padding(.bottom, 6)
        .onChange(of: store.focusAddress, initial: true) { _, on in
            if on { typing = true; store.focusAddress = false }
        }
        .background {
            // Hardware keyboard: ⌘T or ⌘L to type, Ctrl+arrows between spaces, as on the Mac.
            Group {
                Button("New Tab") { typing = true }.keyboardShortcut("t")
                Button("Edit Address") { typing = true }.keyboardShortcut("l")
                Button("New Private Tab") { isPrivate = true; typing = true }.keyboardShortcut("n", modifiers: [.command, .shift])
                Button("Next Space") { step(1) }.keyboardShortcut(.rightArrow, modifiers: .control)
                Button("Previous Space") { step(-1) }.keyboardShortcut(.leftArrow, modifiers: .control)
            }
            .frame(width: 0, height: 0)
            .opacity(0)
            .accessibilityHidden(true)
        }
    }

    private func done() {
        text = ""
        isPrivate = false
        typing = false
    }

    private func step(_ by: Int) {
        let ids = store.library.spaces.map(\.id)
        guard let i = ids.firstIndex(of: store.spaceID) else { return }
        store.spaceID = ids[(i + by + ids.count) % ids.count]
    }
}

extension SearchEngine {
    var label: String {
        switch self {
        case .duckduckgo: "DuckDuckGo"
        case .startpage: "Startpage"
        case .brave: "Brave"
        case .google: "Google"
        case .kagi: "Kagi"
        case .ecosia: "Ecosia"
        case .custom: "the web"
        }
    }
}

private func tabCount(_ n: Int) -> String { n == 1 ? String(localized: "1 tab") : String(localized: "\(n) tabs") }
