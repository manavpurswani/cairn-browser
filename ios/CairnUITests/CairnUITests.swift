import XCTest

/// Drives the real app in a simulator: taps, typing, swipes. Uses the same fixtures as the
/// reader's tests (written by the Mac app's code), in a folder standing in for iCloud.
final class CairnUITests: XCTestCase {
    var app: XCUIApplication!

    override func setUp() {
        continueAfterFailure = false
        app = XCUIApplication()
        app.launchArguments = ["-CairnReset", "YES"]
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
}
