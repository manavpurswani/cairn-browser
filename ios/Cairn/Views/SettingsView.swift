import CairnKit
import SwiftUI

struct SettingsView: View {
    @Environment(AppStore.self) private var store
    @Environment(\.dismiss) private var dismiss
    @State private var picking = false
    @State private var reason: String?
    @State private var signingOut: Account?
    @State private var signedOut: Set<String> = []

    var body: some View {
        NavigationStack {
            List {
                Section {
                    if store.source == .mac {
                        LabeledContent("Reading from", value: "iCloud Drive › \(SyncFolder.folderName() ?? "Cairn")")
                        if let read = store.lastRead {
                            LabeledContent("Last read", value: read.formatted(date: .omitted, time: .shortened))
                        }
                        Button(store.refreshing ? "Reading…" : "Read again") { Task { await store.refresh() } }
                            .disabled(store.refreshing)
                        Button("Choose another folder") { picking = true }
                        Button("Stop reading from the Mac", role: .destructive) { store.disconnect() }
                    } else {
                        Button("Connect Cairn on your Mac") { picking = true }
                    }
                    if let reason { Text(reason).font(.footnote).foregroundStyle(.red) }
                } header: {
                    Text("Your Mac")
                } footer: {
                    Text("The phone only reads your Mac's spaces, pinned tabs and favorites. It never changes them. Your Setup's theme and search engine apply here too.")
                }

                Section {
                    ForEach(store.library.accounts) { account in
                        HStack {
                            VStack(alignment: .leading, spacing: 2) {
                                Text(account.name)
                                Text(spacesUsing(account)).font(.caption).foregroundStyle(.secondary)
                            }
                            Spacer()
                            if signedOut.contains(account.id) {
                                Text("Signed out").font(.footnote).foregroundStyle(.secondary)
                            } else {
                                Button("Sign out") { signingOut = account }
                                    .font(.footnote.weight(.medium))
                            }
                        }
                    }
                } header: {
                    Text("Logins on this phone")
                } footer: {
                    Text("Each login keeps its own cookies, so a space signs in once and stays signed in. Cookies and passwords never leave the phone.")
                }

                Section {
                    LabeledContent("Ad and tracker blocking", value: blockingLabel)
                    if let updated = store.blocker.updated, store.setup.blockAds {
                        LabeledContent("Lists updated", value: updated.formatted(date: .abbreviated, time: .omitted))
                    }
                    if !store.setup.allowAds.isEmpty, store.setup.blockAds {
                        LabeledContent("Let through", value: store.setup.allowAds.joined(separator: ", "))
                    }
                    if !store.phoneAllowsAds.isEmpty, store.setup.blockAds {
                        LabeledContent("Off on this phone", value: store.phoneAllowsAds.sorted().joined(separator: ", "))
                        Button("Block on every site again") { store.blockEverywhereAgain() }
                    }
                } header: {
                    Text("Blocking")
                } footer: {
                    Text("Set in your Setup on the Mac. Uses EasyList and EasyPrivacy from easylist.to, fetched about once a week. Blocking sends nothing anywhere.")
                }

                Section {
                    LabeledContent("History", value: store.setup.history ? store.history.visits.count == 1 ? String(localized: "1 page") : String(localized: "\(store.history.visits.count) pages") : String(localized: "Off"))
                    LabeledContent("Search suggestions", value: store.setup.searchSuggestions ? String(localized: "On") : String(localized: "Off"))
                    LabeledContent("Archive unused tabs", value: archiveLabel)
                    Button("Clear history", role: .destructive) { store.history.clear() }
                        .disabled(store.history.visits.isEmpty)
                } header: {
                    Text("History")
                } footer: {
                    Text("Kept only on this phone, for the address bar's suggestions. Set in your Setup on the Mac; private tabs never add to it.")
                }

                Section("About") {
                    LabeledContent("Version", value: Bundle.main.object(forInfoDictionaryKey: "CFBundleShortVersionString") as? String ?? "")
                    Link("cairnbrowser.com", destination: URL(string: "https://cairnbrowser.com")!)
                    Link("Source code (MIT)", destination: URL(string: "https://github.com/manavpurswani/cairn-browser")!)
                    Link("Privacy", destination: URL(string: "https://cairnbrowser.com/privacy.html")!)
                }
            }
            .navigationTitle("Settings")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar { ToolbarItem(placement: .confirmationAction) { Button("Done") { dismiss() } } }
            .fileImporter(isPresented: $picking, allowedContentTypes: [.folder]) { result in
                guard case let .success(url) = result else { return }
                Task { reason = await store.useFolder(url) }
            }
            .confirmationDialog(signingOut.map { "Sign out of every site in \($0.name)?" } ?? "", isPresented: Binding(get: { signingOut != nil }, set: { if !$0 { signingOut = nil } }), titleVisibility: .visible) {
                Button("Sign out", role: .destructive) {
                    guard let account = signingOut else { return }
                    if let open = store.openTab, store.library.account(of: store.space(open.spaceID)).id == account.id { store.openTab = nil }
                    Task {
                        await store.sessions.signOut(account)
                        signedOut.insert(account.id)
                    }
                }
            } message: {
                Text("Cookies and site data for this login are removed from the phone. Your Mac isn't affected.")
            }
        }
    }

    private var archiveLabel: String {
        switch store.setup.archiveAfterHours {
        case 0: String(localized: "Never")
        case 168: String(localized: "After a week")
        case let h: String(localized: "After \(h) hours")
        }
    }

    private var blockingLabel: String {
        switch store.blocker.state {
        case .off: String(localized: "Off")
        case .preparing: String(localized: "Getting ready…")
        case let .ready(rules): String(localized: "On, \(rules.formatted()) rules")
        case let .failed(message): message
        }
    }

    private func spacesUsing(_ account: Account) -> String {
        let names = store.library.spaces.filter { store.library.account(of: $0).id == account.id }.map(\.name)
        return names.isEmpty ? String(localized: "No spaces use it") : names.formatted(.list(type: .and))
    }
}
