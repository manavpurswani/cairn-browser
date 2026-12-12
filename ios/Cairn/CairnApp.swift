import SwiftUI

@main
struct CairnApp: App {
    @State private var store = AppStore()
    @Environment(\.scenePhase) private var phase

    var body: some Scene {
        WindowGroup {
            RootView()
                .environment(store)
                .preferredColorScheme(store.colorScheme)
                .task { await store.start() }
                .onChange(of: phase) { _, now in
                    // The Mac may have changed your spaces while the phone was away.
                    if now == .active { Task { await store.foreground() } }
                }
        }
    }
}
