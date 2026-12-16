import CairnKit
import Foundation
import XCTest

/// The fixtures are written by the Mac app's own code (test/ios-contract.test.ts), so these
/// tests check the phone reads exactly what the Mac writes, and keeps what the Mac keeps.
final class ContractTests: XCTestCase {
    func fixture(_ name: String) throws -> Data {
        let url = try XCTUnwrap(Bundle.module.url(forResource: name, withExtension: nil, subdirectory: "Fixtures"), "missing fixture \(name)")
        return try Data(contentsOf: url)
    }

    func testReadsTheLibraryTheMacWritesToICloud() throws {
        let lib = try XCTUnwrap(Library.read(try fixture("library.json")))
        XCTAssertEqual(lib.spaces.map(\.name), ["Personal", "School"], "private spaces never reach iCloud")
        let school = lib.spaces[1]
        XCTAssertEqual(school.badge, "📚")
        XCTAssertEqual(lib.spaces[0].badge, "P")
        XCTAssertEqual(school.tint, "#2f6fdf")
        XCTAssertEqual(school.textSize, 1.1)
        XCTAssertEqual(lib.account(of: school).name, "School")
        XCTAssertEqual(lib.account(of: school).email, "student@school.example")
        XCTAssertEqual(lib.account(of: lib.spaces[0]).id, mainAccountID)
        XCTAssertEqual(lib.favorites, ["fav_mail", "fav_cal"])
        XCTAssertEqual(lib.tab("fav_mail")?.favicon, "https://mail.example.com/favicon.ico")
        XCTAssertEqual(lib.tab("pin_news")?.label, "News", "a renamed pinned tab shows its name")
        XCTAssertEqual(lib.folder("folder_read")?.children, ["read_1", "folder_deep"])
        XCTAssertEqual(lib.tabs(in: lib.spaces[0].pinned).map(\.id), ["pin_news", "read_1", "read_2"])
        XCTAssertEqual(lib.tab("read_2")?.url, "https://example.com/ünïcode?q=a b")
        XCTAssertNil(lib.tab("today_a"), "today's tabs stay on the Mac")
        XCTAssertNil(lib.tab("pin_secret"))
    }

    /// Whatever readLibrary keeps of a damaged file, the phone keeps too, field for field.
    func testDamagedLibraryMatchesTheMac() throws {
        let got = try XCTUnwrap(Library.read(try fixture("library-messy.json")))
        let want = try JSONDecoder().decode(Expected.self, from: try fixture("library-messy.expected.json"))

        XCTAssertEqual(got.spaces.map(\.id), want.spaces.map(\.id))
        for (g, w) in zip(got.spaces, want.spaces) {
            XCTAssertEqual(g.name, w.name)
            XCTAssertEqual(g.icon, w.icon)
            XCTAssertEqual(g.tint, w.tint)
            XCTAssertEqual(g.pinned, w.pinned)
            XCTAssertEqual(g.account, w.account, "space \(g.id)")
            XCTAssertEqual(g.textSize, w.textSize)
        }
        XCTAssertEqual(got.favorites, want.favorites)
        XCTAssertEqual(Set(got.items.keys), Set(want.items.keys))
        for (id, w) in want.items {
            switch got.items[id] {
            case let .tab(t)?:
                XCTAssertEqual(w.kind, "tab")
                XCTAssertEqual(t.url, w.url)
                XCTAssertEqual(t.title, w.title)
                XCTAssertEqual(t.rename, w.rename)
            case let .folder(f)?:
                XCTAssertEqual(w.kind, "folder")
                XCTAssertEqual(f.children, w.children)
                XCTAssertEqual(f.name, w.name)
            case nil: XCTFail("missing \(id)")
            }
        }
        XCTAssertEqual(got.accounts.map(\.id), want.accounts.map(\.id))
        XCTAssertEqual(got.accounts.map(\.name), want.accounts.map(\.name))
        XCTAssertEqual(got.accounts.map(\.partition), want.accounts.map(\.partition))
        XCTAssertEqual(got.accounts.map(\.email), want.accounts.map(\.email))
    }

    /// readSent on the Mac (src/shared/library.ts): web pages only, a week at most, newest first.
    func testSentTabsReadLikeTheMac() throws {
        let now = 1_800_000_000_000.0
        let raw = try XCTUnwrap(JSON.parse(Data("""
        [{"url":"javascript:alert(1)","title":"x","at":\(now)},
         {"url":"https://old.example","title":"","at":\(now - 8 * 86_400_000)},
         {"url":"https://a.example","title":"A","at":\(now - 1000)},
         {"url":"https://b.example","title":"B","at":\(now)},
         {"url":"https://b.example","title":"B","at":\(now)},
         "nope"]
        """.utf8)))
        XCTAssertEqual(Library.readSent(raw, now: now).map(\.url), ["https://b.example", "https://a.example"])
    }

    func testUnusableLibrariesAreRefused() {
        for text in ["", "null", "[]", #"{"version":2,"spaces":[{"id":"a"}],"items":{}}"#, #"{"version":1,"spaces":[],"items":{}}"#, #"{"version":1,"spaces":[{"name":"no id"}],"items":{}}"#, #"{"version":1,"spaces":[{"id":"a"}]}"#] {
            XCTAssertNil(Library.read(Data(text.utf8)), text)
        }
    }

    func testEveryPresetReadsAsItself() throws {
        for id in Setup.presetIDs {
            XCTAssertEqual(Setup.read(try fixture("setup-\(id).json")), Setup.preset(id), id)
        }
    }

    func testDamagedSetupsMatchTheMac() throws {
        let want = try JSONDecoder().decode([String: ExpectedSetup].self, from: try fixture("setup-messy.expected.json"))
        XCTAssertFalse(want.isEmpty)
        for (name, w) in want {
            let got = Setup.read(try fixture("setup-messy-\(name).json"))
            XCTAssertEqual(got.name, w.name, name)
            XCTAssertEqual(got.basedOn, w.basedOn, name)
            XCTAssertEqual(got.themeMode.rawValue, w.theme.mode, name)
            XCTAssertEqual(got.accent, w.theme.accent, name)
            XCTAssertEqual(got.search.engine.rawValue, w.search.engine, name)
            XCTAssertEqual(got.search.customURL, w.search.customUrl, name)
            XCTAssertEqual(got.blockAds, w.blockAds, name)
            XCTAssertEqual(got.allowAds, w.allowAds, name)
            XCTAssertEqual(got.radius.rawValue, w.theme.radius, name)
            XCTAssertEqual(got.density.rawValue, w.theme.density, name)
            XCTAssertEqual(got.font.rawValue, w.theme.font, name)
            XCTAssertEqual(got.contrast.rawValue, w.theme.contrast, name)
            XCTAssertEqual(got.sites, w.sites.map { SiteRule(match: $0.match, css: $0.css, zoom: $0.zoom, ads: $0.ads) }, name)
            XCTAssertEqual(got.archiveAfterHours, w.archiveAfterHours, name)
            XCTAssertEqual(got.history, w.history, name)
            XCTAssertEqual(got.searchSuggestions, w.searchSuggestions, name)
        }
    }

    func testSiteZoomAndCSSFollowTheMac() throws {
        let setup = Setup.read(try fixture("setup-messy-site-rules.json"))
        let space = Space(id: "s", name: "S", textSize: 1.1)
        XCTAssertEqual(setup.zoom(host: "read.example", space: space), 1.26, "rounded to hundredths, and a site's zoom beats the space's")
        XCTAssertEqual(setup.zoom(host: "elsewhere.example", space: space), 1.1)
        XCTAssertEqual(setup.zoom(host: "elsewhere.example", space: nil), 1)
        XCTAssertEqual(setup.rules(host: "read.example").compactMap(\.css), ["p { line-height: 1.7 }"])
        XCTAssertTrue(setup.rules(host: "leak.example").isEmpty, "CSS that can load something is refused")
        XCTAssertTrue(setup.rules(host: "a.wide.example").isEmpty, "zoom under 0.5 is ignored")
    }

    func testRoutesSendSitesToTheirSpace() throws {
        let lib = try XCTUnwrap(Library.read(try fixture("library.json")))
        XCTAssertEqual(lib.spaces[1].routes, ["canvas.school.example", "docs.example.com/a/school"])
        XCTAssertEqual(lib.spaces[1].schedule.count, 2)
        let cases = try JSONDecoder().decode([RouteCase].self, from: try fixture("routes.json"))
        XCTAssertGreaterThan(cases.count, 5)
        for c in cases { XCTAssertEqual(lib.routeFor(c.url)?.id, c.space, c.url) }
    }

    func testTimetablesBringTheirSpaceForward() throws {
        let lib = try XCTUnwrap(Library.read(try fixture("library.json")))
        let cases = try JSONDecoder().decode([ScheduleCase].self, from: try fixture("schedule.json"))
        XCTAssertEqual(cases.count, 7 * 12)
        for c in cases {
            let p = c.time.split(separator: ":").compactMap { Int($0) }
            XCTAssertEqual(lib.scheduledSpace(weekday: c.day, minute: p[0] * 60 + p[1])?.id, c.space, "\(c.day) \(c.time)")
            // The same through a real date: 2026-12-13 is a Sunday.
            let date = try XCTUnwrap(Calendar.current.date(from: DateComponents(year: 2026, month: 12, day: 13 + c.day, hour: p[0], minute: p[1])))
            XCTAssertEqual(lib.scheduledSpace(at: date)?.id, c.space)
        }
    }

    func testRoutesAreTidiedLikeTheMac() {
        XCTAssertEqual(cleanRoute(" https://www.Docs.Google.com/a/// "), "docs.google.com/a")
        XCTAssertEqual(cleanRoute("localhost"), nil)
        XCTAssertEqual(cleanRoute("has space.com"), nil)
        XCTAssertFalse(routeMatches("example.com", "https://notexample.com/"))
        XCTAssertTrue(routeMatches("example.com/a", "https://example.com/A/b"))
    }

    func testCitationsMatchTheMac() throws {
        let cases = try JSONDecoder().decode([CiteCase].self, from: try fixture("citations.json"))
        XCTAssertGreaterThan(cases.count, 5)
        let accessed = try XCTUnwrap(Calendar.current.date(from: DateComponents(year: 2026, month: 12, day: 12)))
        for c in cases {
            XCTAssertEqual(Cite.apa(c.meta), c.apa)
            XCTAssertEqual(Cite.mla(c.meta, accessed: accessed), c.mla)
        }
    }

    func testSitesThatAllowAds() throws {
        let setup = Setup.read(try fixture("setup-messy-site-rules.json"))
        XCTAssertTrue(setup.allowsAds(host: "shop.example.com"))
        XCTAssertTrue(setup.allowsAds(host: "m.shop.example.com"))
        XCTAssertFalse(setup.allowsAds(host: "example.com"))
        XCTAssertFalse(setup.allowsAds(host: "notshop.example.com"))
        XCTAssertTrue(setup.allowsAds(host: "www.news.example"))
        XCTAssertFalse(setup.allowsAds(host: "news.example"), "*. means subdomains only")
        XCTAssertFalse(setup.allowsAds(host: "zoomed.example"))
    }

    func testAddressBarMatchesTheMac() throws {
        let cases = try JSONDecoder().decode([ResolveCase].self, from: try fixture("resolve-input.json"))
        XCTAssertGreaterThan(cases.count, 50)
        for c in cases {
            let search = Search(engine: try XCTUnwrap(SearchEngine(rawValue: c.search.engine)), customURL: c.search.customUrl)
            XCTAssertEqual(resolveInput(c.input, search: search), c.url, "\(c.input) with \(c.search.engine)")
        }
    }

    func testEachAccountGetsItsOwnStableCookieStore() {
        let main = Library.mainAccount()
        let school = Account(id: "acct_school", name: "School", partition: "persist:cairn-account-school")
        XCTAssertEqual(main.dataStoreID, Library.mainAccount().dataStoreID)
        XCTAssertNotEqual(main.dataStoreID, school.dataStoreID)
        XCTAssertEqual(school.dataStoreID, Account(id: "renamed", name: "Other name", partition: school.partition).dataStoreID, "keyed on the partition, which never changes")
    }

    // The fixtures' shapes, decoded strictly so a typo in either side shows up.
    struct Expected: Decodable {
        struct S: Decodable { var id, name, icon, tint: String; var pinned: [String]; var account: String?; var textSize: Double? }
        struct I: Decodable { var kind: String; var url, title, rename, name: String?; var children: [String]? }
        struct A: Decodable { var id, name, partition: String; var email: String? }
        var spaces: [S]
        var favorites: [String]
        var items: [String: I]
        var accounts: [A]
    }

    struct ExpectedSetup: Decodable {
        struct T: Decodable { var mode, accent, radius, density, font, contrast: String }
        struct R: Decodable { var match: String; var css: String?; var zoom: Double?; var ads: Bool? }
        struct S: Decodable { var engine: String; var customUrl: String? }
        var name, basedOn: String
        var theme: T
        var search: S
        var blockAds: Bool
        var allowAds: [String]
        var sites: [R]
        var archiveAfterHours: Int
        var history, searchSuggestions: Bool
    }

    struct RouteCase: Decodable { var url: String; var space: String? }
    struct ScheduleCase: Decodable { var day: Int; var time: String; var space: String? }
    struct CiteCase: Decodable { var meta: PageMeta; var apa, mla: String }

    struct ResolveCase: Decodable {
        var search: ExpectedSetup.S
        var input, url: String
    }
}

final class NavigationTests: XCTestCase {
    func testOnlyWebPagesOpenInATab() {
        for ok in ["https://example.com", "http://localhost:3000/x", "about:blank", "HTTPS://EXAMPLE.COM"] { XCTAssertTrue(isNavigable(ok), ok) }
        for no in ["file:///etc/hosts", "javascript:alert(1)", "data:text/html,hi", "https://", "mailto:a@b.c", "", "about:config"] { XCTAssertFalse(isNavigable(no), no) }
    }

    func testTypedTextNeverBecomesAFileOrScript() {
        let search = Search(engine: .duckduckgo)
        XCTAssertFalse(isNavigable(resolveInput("file:///etc/hosts", search: search)))
        XCTAssertTrue(resolveInput("javascript:alert(1)", search: search).hasPrefix("https://duckduckgo.com/?q="))
    }
}
