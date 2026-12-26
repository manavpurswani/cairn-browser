import Network
import XCTest

/// Drives the real app in a simulator: taps, typing, swipes. Uses the same fixtures as the
/// reader's tests (written by the Mac app's code), in a folder standing in for iCloud.
final class CairnUITests: XCTestCase {
    var app: XCUIApplication!

    override func setUp() {
        continueAfterFailure = false
        app = XCUIApplication()
        app.launchArguments = ["-CairnReset", "YES", "-CairnNoSchedule", "YES"]
    }

    /// A folder with the Mac's two files, as iCloud Drive/Cairn would have them.
    func macFolder() throws -> String {
        // Copied into this test bundle at build time, so nothing in the simulator reads the repo's folder.
        let fixtures = try XCTUnwrap(Bundle(for: CairnUITests.self).url(forResource: "Fixtures", withExtension: nil))
        let dir = FileManager.default.temporaryDirectory.appendingPathComponent("Cairn-\(UUID().uuidString)", isDirectory: true)
        try FileManager.default.createDirectory(at: dir, withIntermediateDirectories: true)
        try FileManager.default.copyItem(at: fixtures.appendingPathComponent("library.json"), to: dir.appendingPathComponent("library.json"))
        try FileManager.default.copyItem(at: fixtures.appendingPathComponent("setup-student.json"), to: dir.appendingPathComponent("setup.json"))
        return dir.path
    }

    func launchWithMac() throws {
        app.launchArguments += ["-CairnDemoFolder", try macFolder()]
        app.launch()
    }

    /// The App Store screenshots, from the store-screenshots workflow only (it sets
    /// TEST_RUNNER_CAIRN_STORE_SCREENSHOTS=1). Real public pages, a demo library from the Mac's code.
    func testStoreScreenshots() throws {
        try XCTSkipUnless(ProcessInfo.processInfo.environment["CAIRN_STORE_SCREENSHOTS"] == "1", "only for the store-screenshots workflow")
        let fixtures = try XCTUnwrap(Bundle(for: CairnUITests.self).url(forResource: "Fixtures", withExtension: nil))
        let dir = FileManager.default.temporaryDirectory.appendingPathComponent("Cairn-store", isDirectory: true)
        try? FileManager.default.removeItem(at: dir)
        try FileManager.default.createDirectory(at: dir, withIntermediateDirectories: true)
        try FileManager.default.copyItem(at: fixtures.appendingPathComponent("library-store.json"), to: dir.appendingPathComponent("library.json"))
        try FileManager.default.copyItem(at: fixtures.appendingPathComponent("setup-classic.json"), to: dir.appendingPathComponent("setup.json"))
        app.launchArguments += ["-CairnDemoFolder", dir.path]
        app.launch()

        let cairn = app.staticTexts["Cairn"].firstMatch
        XCTAssertTrue(cairn.waitForExistence(timeout: 15))
        sleep(3)
        shot("1-spaces")

        cairn.tap()
        // The address shows before the page has drawn: wait for the article's own text.
        XCTAssertTrue(app.webViews.staticTexts.matching(NSPredicate(format: "label CONTAINS 'human-made'")).firstMatch.waitForExistence(timeout: 30))
        sleep(3)
        shot("2-page")

        app.buttons["Page actions"].tap()
        sleep(1)
        shot("3-menu")
        app.buttons["Reader"].tap()
        sleep(3)
        shot("4-reader")
        app.buttons["Done"].firstMatch.tap()

        app.buttons["Back to Personal"].tap()
        XCTAssertTrue(app.buttons["School"].waitForExistence(timeout: 5))
        app.buttons["School"].tap()
        sleep(2)
        shot("5-school")
    }

    private func shot(_ name: String) {
        let attachment = XCTAttachment(screenshot: XCUIScreen.main.screenshot())
        attachment.name = name
        attachment.lifetime = .keepAlways
        add(attachment)
    }

    /// Plain http:// sites still exist (old blogs, school intranets, router pages); a browser opens them.
    func testPlainHttpSitesOpen() throws {
        try launchWithMac()
        let field = app.textFields.firstMatch
        XCTAssertTrue(field.waitForExistence(timeout: 10))
        field.tap()
        field.typeText("http://example.com\n")
        // example.com's wording changes now and then; it always says it's for documentation examples.
        let loaded = app.webViews.staticTexts.matching(NSPredicate(format: "label CONTAINS 'documentation examples'")).firstMatch.waitForExistence(timeout: 20)
        if !loaded {
            let texts = app.webViews.staticTexts.allElementsBoundByIndex.prefix(8).map(\.label)
            let address = app.buttons.matching(NSPredicate(format: "label BEGINSWITH 'Address'")).firstMatch.label
            XCTFail("a plain http page loads. Address button: \(address). Page text: \(texts)")
        }
        XCTAssertTrue(app.buttons["Address: example.com, not secure. Edit"].exists, "and says it isn't secure")
    }

    func testFirstRunOffersTheFolderOrNoMac() {
        app.launch()
        XCTAssertTrue(app.staticTexts["Your Mac's spaces, on your phone"].waitForExistence(timeout: 10))
        XCTAssertTrue(app.buttons["Choose the Cairn folder"].exists)
        app.buttons["Start without a Mac"].tap()
        XCTAssertTrue(app.staticTexts["Personal"].waitForExistence(timeout: 5))
        XCTAssertTrue(app.staticTexts["Pinned tabs come from Cairn on your Mac. Connect it in Settings to see them here."].exists)
    }

    func testSpacesFavoritesAndFoldersFromTheMac() throws {
        try launchWithMac()
        XCTAssertTrue(app.staticTexts["Personal"].waitForExistence(timeout: 10))
        XCTAssertTrue(app.buttons["Mail"].exists, "favorites")
        XCTAssertTrue(app.staticTexts["News"].exists, "a renamed pinned tab shows its name")
        XCTAssertTrue(app.staticTexts["A long post"].exists, "an open folder shows what's in it")
        XCTAssertFalse(app.staticTexts["Ünïcode"].exists, "a closed folder doesn't")
        app.staticTexts["Later"].tap()
        XCTAssertTrue(app.staticTexts["Ünïcode"].waitForExistence(timeout: 3))
        XCTAssertFalse(app.staticTexts["Private"].exists, "private spaces never leave the Mac")

        // Switch by the strip, then back by swiping.
        app.buttons["School"].tap()
        XCTAssertTrue(app.staticTexts["Canvas"].waitForExistence(timeout: 3))
        XCTAssertTrue(app.staticTexts["Logins: School"].exists)
        app.swipeRight()
        XCTAssertTrue(app.staticTexts["News"].waitForExistence(timeout: 3))
    }

    func testASpaceNotSignedInOnThePhoneOffersToSignIn() throws {
        try launchWithMac()
        _ = app.buttons["School"].firstMatch.waitForExistence(timeout: 10)
        app.buttons["School"].tap()
        XCTAssertTrue(app.staticTexts["Not signed in on this phone yet"].waitForExistence(timeout: 5))
        XCTAssertTrue(app.buttons["Sign in as student@school.example"].exists)
    }

    func testTypingOpensAPhoneTabThatStaysInItsSpace() throws {
        try launchWithMac()
        let field = app.textFields.firstMatch
        XCTAssertTrue(field.waitForExistence(timeout: 10))
        XCTAssertTrue(field.placeholderValue?.contains("DuckDuckGo") ?? false, "the Setup's search engine")
        field.tap()
        field.typeText("cairn browser test\n")
        // The page screen: back to the space by its badge.
        let back = app.buttons["Back to Personal"]
        XCTAssertTrue(back.waitForExistence(timeout: 5))
        XCTAssertTrue(app.buttons.matching(NSPredicate(format: "label CONTAINS 'duckduckgo.com'")).firstMatch.waitForExistence(timeout: 10))
        back.tap()
        XCTAssertTrue(app.buttons["Close all"].waitForExistence(timeout: 5))
        let close = app.buttons.matching(NSPredicate(format: "label BEGINSWITH 'Close ' AND label != 'Close all'")).firstMatch
        close.tap()
        XCTAssertTrue(app.staticTexts["Pages you open from the address bar stay here, on this phone only."].waitForExistence(timeout: 3))
    }

    func testSettingsShowWhereSpacesComeFromAndTheLogins() throws {
        try launchWithMac()
        _ = app.buttons["Settings"].firstMatch.waitForExistence(timeout: 10)
        app.buttons["Settings"].firstMatch.tap()
        XCTAssertTrue(app.staticTexts["Reading from"].waitForExistence(timeout: 5))
        XCTAssertTrue(app.staticTexts["Logins on this phone"].exists || app.staticTexts["LOGINS ON THIS PHONE"].exists)
        XCTAssertTrue(app.staticTexts["School"].exists)
        app.buttons["Done"].tap()
        XCTAssertTrue(app.staticTexts["Personal"].waitForExistence(timeout: 3))
    }

    /* ---------- Pages: served from this test process, so nothing depends on the internet ---------- */

    func launchWithPage(_ path: String) throws -> PageServer {
        let server = try PageServer()
        app.launchArguments += ["-CairnDemoOpen", "http://127.0.0.1:\(server.port)\(path)"]
        try launchWithMac()
        XCTAssertTrue(app.buttons["Address: 127.0.0.1, not secure. Edit"].waitForExistence(timeout: 15), "test pages are plain http, so the address says not secure")
        return server
    }

    func testReaderShowsTheArticle() throws {
        let server = try launchWithPage("/article")
        app.buttons["Page actions"].tap()
        app.buttons["Reader"].tap()
        XCTAssertTrue(app.webViews.staticTexts["How cairns are built"].waitForExistence(timeout: 10))
        XCTAssertTrue(app.navigationBars["Trail Notes"].exists, "the reader, titled with the site's name")
        app.buttons["Done"].tap()
        XCTAssertTrue(app.buttons["Page actions"].waitForExistence(timeout: 5))
        _ = server
    }

    func testCitationIsCopied() throws {
        let server = try launchWithPage("/article")
        XCTAssertTrue(app.webViews.staticTexts["How cairns are built"].waitForExistence(timeout: 15), "the page has loaded")
        app.buttons["Page actions"].tap()
        app.buttons["Copy Citation"].tap()
        app.buttons["APA"].tap()
        XCTAssertTrue(app.staticTexts["APA citation copied"].waitForExistence(timeout: 5))
        _ = server
    }

    /// Keyboard shortcuts (⌘F, ⌘+) are buttons with the same names as the menu's, kept off screen: tap the one you can see.
    private func tapVisible(_ name: String) throws {
        let matches = app.buttons.matching(identifier: name)
        XCTAssertTrue(matches.firstMatch.waitForExistence(timeout: 3), "no \(name)")
        try XCTUnwrap(matches.allElementsBoundByIndex.last(where: \.isHittable), "no visible \(name)").tap()
    }

    func testFindAndTextSize() throws {
        let server = try launchWithPage("/article")
        app.buttons["Page actions"].tap()
        try tapVisible("Bigger Text")
        // The menu may stay open after a size step, or close with an animation that swallows a tap
        // made during it. Reopen it only once it has closed, and try again if a tap was lost.
        let size = app.buttons["110%"]
        for _ in 0..<4 where !size.waitForExistence(timeout: 2) {
            if !app.buttons.matching(identifier: "Bigger Text").allElementsBoundByIndex.contains(where: \.isHittable) { app.buttons["Page actions"].tap() }
        }
        XCTAssertTrue(size.exists, "one step up from 100%")
        try tapVisible("Find on Page")
        XCTAssertTrue(app.searchFields.firstMatch.waitForExistence(timeout: 5) || app.textFields.firstMatch.waitForExistence(timeout: 1))
        _ = server
    }

    func testPrivateTabsKeepToThemselves() throws {
        let server = try PageServer()
        try launchWithMac()
        let field = app.textFields.firstMatch
        XCTAssertTrue(field.waitForExistence(timeout: 10))
        field.tap()
        app.buttons["Private tab"].tap()
        field.typeText("http://127.0.0.1:\(server.port)/article\n")
        let back = app.buttons["Back to Personal. This is a private tab"]
        XCTAssertTrue(back.waitForExistence(timeout: 10))
        back.tap()
        XCTAssertTrue(app.staticTexts["Private tabs keep no history or cookies, and close when Cairn quits."].waitForExistence(timeout: 5))
        XCTAssertTrue(app.staticTexts["Pages you open from the address bar stay here, on this phone only."].exists, "not saved with the phone's tabs")
        app.buttons.matching(identifier: "Close all").firstMatch.tap()
        XCTAssertFalse(app.staticTexts["Private tabs keep no history or cookies, and close when Cairn quits."].waitForExistence(timeout: 2))
    }

    func testVisitedPagesAreSuggested() throws {
        let server = try launchWithPage("/article")
        app.buttons["Back to Personal"].tap()
        let field = app.textFields.firstMatch
        XCTAssertTrue(field.waitForExistence(timeout: 5))
        field.tap()
        field.typeText("cairns")
        XCTAssertTrue(app.buttons.matching(NSPredicate(format: "label CONTAINS 'How cairns are built'")).firstMatch.waitForExistence(timeout: 5))
        _ = server
    }
}

/// A tiny web server on 127.0.0.1 for the simulator to load test pages from.
final class PageServer {
    let listener: NWListener
    let port: UInt16

    static let article = """
    <!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width">
    <title>How cairns are built</title><meta name="author" content="Jane Q. Doe">
    <meta property="article:published_time" content="2024-03-05T10:00:00Z"><meta property="og:site_name" content="Trail Notes"></head>
    <body><nav>Home · About · Contact</nav><article><h1>How cairns are built</h1>
    <p>A cairn is a pile of stones raised by people, usually to mark a path across ground where a path is hard to see. Walkers add a stone as they pass, and over years a small heap becomes a landmark that can be seen from far off in fog or snow.</p>
    <p>Building one well takes patience. The widest, flattest stones go at the bottom, and each layer is set so its weight presses down through the stones below rather than pushing them outward. A good cairn leans slightly inward, like a short tower, and sheds rain instead of holding it.</p>
    <p>Many hill walkers now ask people not to build new cairns, because extra piles confuse the real route and moving stones disturbs the plants and insects that live beneath them. Adding a stone to an existing marker is a different matter.</p>
    <p>When you come to a cairn in bad weather, look for the next one before leaving it. The line between them is the path, even when the ground itself shows nothing.</p>
    </article></body></html>
    """

    init() throws {
        let params = NWParameters.tcp
        params.requiredLocalEndpoint = NWEndpoint.hostPort(host: "127.0.0.1", port: .any)
        listener = try NWListener(using: params)
        let ready = DispatchSemaphore(value: 0)
        listener.stateUpdateHandler = { if case .ready = $0 { ready.signal() } }
        listener.newConnectionHandler = { conn in
            conn.start(queue: .global())
            conn.receive(minimumIncompleteLength: 1, maximumLength: 65_536) { _, _, _, _ in
                let body = Data(PageServer.article.utf8)
                let head = "HTTP/1.1 200 OK\r\nContent-Type: text/html; charset=utf-8\r\nContent-Length: \(body.count)\r\nConnection: close\r\n\r\n"
                conn.send(content: Data(head.utf8) + body, completion: .contentProcessed { _ in conn.cancel() })
            }
        }
        listener.start(queue: .global())
        _ = ready.wait(timeout: .now() + 5)
        port = listener.port?.rawValue ?? 0
    }

    deinit { listener.cancel() }
}
