import CairnKit
import SwiftUI
import UIKit

/// Cairn's palette, the same as the Mac's (src/renderer/src/index.css): warm stone grounds,
/// near-black ink, and each space's tint mixed into the chrome.
enum Palette {
    static let stone = dynamic(light: 0xEFEDEA, dark: 0x181716)
    static let surface = dynamic(light: 0xFBFAF8, dark: 0x22201E)
    static let ink = dynamic(light: 0x1D1B19, dark: 0xEDEBE8)

    /// From the Setup's theme: high contrast darkens secondary text and lines; the radius
    /// scale squares or rounds every corner. Set by the store; views redraw when they change.
    nonisolated(unsafe) static var highContrast = false
    nonisolated(unsafe) static var radiusScale: CGFloat = 1

    static func corner(_ r: CGFloat) -> CGFloat { r * radiusScale }

    /// Private tabs wear one colour of their own, whatever the space's tint.
    static let privateTint = UIColor(rgb: 0x5B4E86)

    static func dynamic(light: UInt32, dark: UInt32) -> UIColor {
        UIColor { $0.userInterfaceStyle == .dark ? UIColor(rgb: dark) : UIColor(rgb: light) }
    }

    /// The chrome behind a space: its tint mixed into the stone (11% light, 8% dark, as on the Mac).
    static func chrome(_ tint: UIColor) -> Color {
        Color(UIColor { t in
            let dark = t.userInterfaceStyle == .dark
            return stone.resolvedColor(with: t).mixed(with: tint, amount: dark ? 0.08 : 0.11)
        })
    }

    /// A tinted pair: pale ground and dark ink of the space's hue, for badges and selection.
    static func ground(_ tint: UIColor) -> Color {
        Color(UIColor { t in surface.resolvedColor(with: t).mixed(with: tint, amount: 0.14) })
    }

    static func tintInk(_ tint: UIColor) -> Color {
        Color(UIColor { t in ink.resolvedColor(with: t).mixed(with: tint, amount: 0.72) })
    }

    static func secondaryInk() -> Color {
        Color(UIColor { t in ink.resolvedColor(with: t).mixed(with: stone.resolvedColor(with: t), amount: highContrast ? 0.14 : 0.38) })
    }

    static func line() -> Color {
        Color(UIColor { t in ink.resolvedColor(with: t).withAlphaComponent(highContrast ? 0.3 : t.userInterfaceStyle == .dark ? 0.12 : 0.1) })
    }
}

extension UIColor {
    convenience init(rgb: UInt32) {
        self.init(red: CGFloat((rgb >> 16) & 0xFF) / 255, green: CGFloat((rgb >> 8) & 0xFF) / 255, blue: CGFloat(rgb & 0xFF) / 255, alpha: 1)
    }

    /// "#rrggbb", or nil.
    convenience init?(hex: String) {
        guard hex.count == 7, hex.hasPrefix("#"), let v = UInt32(hex.dropFirst(), radix: 16) else { return nil }
        self.init(rgb: v)
    }

    func mixed(with other: UIColor, amount: CGFloat) -> UIColor {
        var (r1, g1, b1, a1): (CGFloat, CGFloat, CGFloat, CGFloat) = (0, 0, 0, 0)
        var (r2, g2, b2, a2): (CGFloat, CGFloat, CGFloat, CGFloat) = (0, 0, 0, 0)
        getRed(&r1, green: &g1, blue: &b1, alpha: &a1)
        other.getRed(&r2, green: &g2, blue: &b2, alpha: &a2)
        let k = max(0, min(1, amount))
        return UIColor(red: r1 + (r2 - r1) * k, green: g1 + (g2 - g1) * k, blue: b1 + (b2 - b1) * k, alpha: a1 + (a2 - a1) * k)
    }
}

extension Radius {
    var scale: CGFloat {
        switch self {
        case .square: 0.4
        case .soft: 1
        case .round: 1.45
        }
    }
}

extension ThemeFont {
    var design: SwiftUI.Font.Design {
        switch self {
        case .system: .default
        case .rounded: .rounded
        case .mono: .monospaced
        }
    }
}

extension Color {
    static let stone = Color(Palette.stone)
    static let surface = Color(Palette.surface)
    static let ink = Color(Palette.ink)
}

/// Motion that confirms an action, never decoration: short, ease-out, and none at all
/// when Reduce Motion is on.
enum Motion {
    static let quick = Animation.easeOut(duration: 0.22)
    static func quick(_ reduce: Bool) -> Animation? { reduce ? nil : quick }
}
