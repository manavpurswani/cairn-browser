import CairnKit
import SwiftUI

struct RootView: View {
    @Environment(AppStore.self) private var store
    @Environment(\.accessibilityReduceMotion) private var reduceMotion

    var body: some View {
        ZStack {
            if store.source == .unset {
                WelcomeView()
            } else {
                SpacesView()
                if let open = store.openTab {
                    BrowserView(open: open)
                        .id(open.sessionKeyForView(store))
                        .transition(reduceMotion ? .opacity : .move(edge: .bottom))
                        .zIndex(1)
                }
            }
        }
        .animation(Motion.quick(reduceMotion), value: store.openTab)
        .overlay(alignment: .bottom) {
            if let toast = store.toast {
                Text(toast)
                    .font(.subheadline.weight(.medium))
                    .foregroundStyle(Color.stone)
                    .padding(.horizontal, 16)
                    .padding(.vertical, 10)
                    .background(Capsule().fill(Color.ink))
                    .padding(.bottom, 120)
                    .transition(.opacity)
                    .accessibilityAddTraits(.isStaticText)
                    .onAppear { UIAccessibility.post(notification: .announcement, argument: toast) }
            }
        }
        .animation(Motion.quick(reduceMotion), value: store.toast)
        // The Setup's theme: its font, a larger layout, its corners and contrast.
        .fontDesign(store.setup.font.design)
        .dynamicTypeSize(store.setup.density == .large ? DynamicTypeSize.xLarge ... .accessibility5 : DynamicTypeSize.xSmall ... .accessibility5)
        .id("\(store.setup.contrast)|\(store.setup.radius)")
    }
}

@MainActor private extension OpenTab {
    func sessionKeyForView(_ store: AppStore) -> String {
        sessionKey(account: store.library.account(of: store.space(spaceID)))
    }
}

/// First run: pick the iCloud folder your Mac writes to, or start without a Mac.
struct WelcomeView: View {
    @Environment(AppStore.self) private var store
    @State private var picking = false
    @State private var reason: String?

    var body: some View {
        VStack(alignment: .leading, spacing: 0) {
            Spacer()
            Image("Mark")
                .resizable()
                .frame(width: 64, height: 64)
                .clipShape(RoundedRectangle(cornerRadius: Palette.corner(15), style: .continuous))
                .accessibilityHidden(true)
                .padding(.bottom, 28)
            Text("Your Mac's spaces, on your phone")
                .font(.system(.largeTitle, design: .default, weight: .bold))
                .foregroundStyle(Color.ink)
                .fixedSize(horizontal: false, vertical: true)
            Text("Cairn reads the spaces, pinned tabs and favorites your Mac keeps in iCloud Drive. It never changes them, and nothing goes to a Cairn server.")
                .font(.body)
                .foregroundStyle(Palette.secondaryInk())
                .padding(.top, 12)
                .fixedSize(horizontal: false, vertical: true)

            VStack(alignment: .leading, spacing: 10) {
                Step(n: "1", text: "On your Mac, open Cairn's Setup and Settings and turn on Sync through iCloud Drive.")
                Step(n: "2", text: "Here, choose iCloud Drive, then the folder called Cairn.")
            }
            .padding(.top, 28)

            if let reason {
                Text(reason)
                    .font(.callout)
                    .foregroundStyle(Palette.tintInk(UIColor(hex: spaceTints[0])!))
                    .padding(.top, 20)
                    .fixedSize(horizontal: false, vertical: true)
                    .accessibilityAddTraits(.updatesFrequently)
            }
            Spacer()

            Button { picking = true } label: {
                Text("Choose the Cairn folder").frame(maxWidth: .infinity)
            }
            .buttonStyle(PrimaryButton(tint: UIColor(hex: store.setup.accent) ?? UIColor(rgb: 0xD4573B)))

            Button("Start without a Mac") { store.startWithoutMac() }
                .font(.body.weight(.medium))
                .foregroundStyle(Color.ink)
                .frame(maxWidth: .infinity, minHeight: 48)
                .padding(.top, 4)
        }
        .padding(.horizontal, 24)
        .padding(.bottom, 12)
        .background(Color.stone.ignoresSafeArea())
        .fileImporter(isPresented: $picking, allowedContentTypes: [.folder]) { result in
            guard case let .success(url) = result else { return }
            Task { reason = await store.useFolder(url) }
        }
    }

    private struct Step: View {
        let n: String
        let text: LocalizedStringKey
        var body: some View {
            HStack(alignment: .firstTextBaseline, spacing: 12) {
                Text(n)
                    .font(.footnote.weight(.semibold).monospacedDigit())
                    .frame(width: 22, height: 22)
                    .background(Circle().fill(Palette.line()))
                    .foregroundStyle(Color.ink)
                Text(text)
                    .font(.callout)
                    .foregroundStyle(Color.ink)
                    .fixedSize(horizontal: false, vertical: true)
            }
        }
    }
}

struct PrimaryButton: ButtonStyle {
    let tint: UIColor
    @Environment(\.accessibilityReduceMotion) private var reduceMotion

    func makeBody(configuration: Configuration) -> some View {
        configuration.label
            .font(.body.weight(.semibold))
            .foregroundStyle(.white)
            .padding(.horizontal, 22)
            .frame(minHeight: 52)
            .background(RoundedRectangle(cornerRadius: Palette.corner(14), style: .continuous).fill(Color(tint)))
            .scaleEffect(configuration.isPressed && !reduceMotion ? 0.98 : 1)
            .animation(.easeOut(duration: 0.12), value: configuration.isPressed)
    }
}
