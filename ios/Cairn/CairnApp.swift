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
                .task {
                    // A timetable slot can start while Cairn is open.
                    while !Task.isCancelled {
                        try? await Task.sleep(for: .seconds(30))
                        if phase == .active { store.checkSchedule() }
                    }
                }
                .onChange(of: phase) { _, now in
                    // The Mac may have changed your spaces while the phone was away.
                    if now == .active { Task { await store.foreground() } }
                }
        }
    }
}
