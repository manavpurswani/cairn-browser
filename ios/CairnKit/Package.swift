// swift-tools-version: 5.9
// What the iPhone app knows about Cairn's files, kept apart from the app so it can be
// tested on a Mac with `swift test`, no simulator needed.
import PackageDescription

let package = Package(
    name: "CairnKit",
    platforms: [.iOS(.v17), .macOS(.v14)],
    products: [.library(name: "CairnKit", targets: ["CairnKit"])],
    targets: [
        .target(name: "CairnKit"),
        .testTarget(name: "CairnKitTests", dependencies: ["CairnKit"], resources: [.copy("Fixtures")]),
    ]
)
