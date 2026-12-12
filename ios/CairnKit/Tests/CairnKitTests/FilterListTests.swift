@testable import CairnKit
import Foundation
import WebKit
import XCTest

final class FilterListTests: XCTestCase {
    func rule(_ line: String) -> [String: Any]? { FilterList.network(line)?.json }
    func trigger(_ line: String) -> [String: Any]? { rule(line)?["trigger"] as? [String: Any] }
    func matches(_ filter: String, _ url: String) -> Bool { url.matches(filter, caseInsensitive: true) }

    func testDomainRulesMatchTheDomainAndItsSubdomainsOnly() throws {
        let f = try XCTUnwrap(trigger("||ads.example.com^")?["url-filter"] as? String)
        XCTAssertTrue(matches(f, "https://ads.example.com/x.js"))
        XCTAssertTrue(matches(f, "https://cdn.ads.example.com/x.js"))
        XCTAssertTrue(matches(f, "http://ads.example.com:8080/"))
        XCTAssertFalse(matches(f, "https://ads.example.community/"))
        XCTAssertFalse(matches(f, "https://badads.example.com/"))
        XCTAssertFalse(matches(f, "https://example.com/?u=https://ads.example.com/"))
    }

    func testPathsWildcardsAndSeparators() throws {
        let f = try XCTUnwrap(trigger("/banner/*/img^")?["url-filter"] as? String)
        XCTAssertTrue(matches(f, "https://site.com/banner/big/img?x=1"))
        XCTAssertFalse(matches(f, "https://site.com/banners/big/im"))
        let start = try XCTUnwrap(trigger("|https://track.")?["url-filter"] as? String)
        XCTAssertTrue(matches(start, "https://track.site.com/"))
        XCTAssertFalse(matches(start, "https://site.com/https://track."))
        let end = try XCTUnwrap(trigger("swf|")?["url-filter"] as? String)
        XCTAssertTrue(matches(end, "https://a.com/x.swf"))
        XCTAssertFalse(matches(end, "https://a.com/x.swf?y"))
    }

    func testOptionsBecomeTriggers() throws {
        let t = try XCTUnwrap(trigger("||tracker.net^$script,third-party,domain=news.com|~blog.news.com"))
        XCTAssertEqual(t["resource-type"] as? [String], ["script"])
        XCTAssertEqual(t["load-type"] as? [String], ["third-party"])
        XCTAssertEqual(t["if-domain"] as? [String], ["*news.com"])
        XCTAssertNil(t["unless-domain"], "WebKit can't take both")
        XCTAssertEqual(trigger("||x.com^$~third-party")?["load-type"] as? [String], ["first-party"])
        XCTAssertEqual(trigger("||x.com^$domain=~a.com|~b.org")?["unless-domain"] as? [String], ["*a.com", "*b.org"])
        XCTAssertEqual(trigger("||x.com^$subdocument")?["load-context"] as? [String], ["child-frame"])
        XCTAssertEqual((rule("@@||x.com/ok.js")?["action"] as? [String: String])?["type"], "ignore-previous-rules")
    }

    func testRulesWebKitCantExpressAreLeftOut() {
        for line in ["/ads[0-9]+/", "||x.com^$redirect=noop.js", "||x.com^$csp=script-src 'none'", "||x.com^$~script", "@@||x.com^$document", "@@||x.com^$generichide", "||x.com^$removeparam=utm", "||x.com/ünï", "*", "||", "$third-party"] {
            XCTAssertNil(FilterList.network(line), line)
        }
    }

    func testHidingRules() {
        XCTAssertEqual(FilterList.cosmetic("##.ad-banner"), .generic(".ad-banner"))
        XCTAssertEqual(FilterList.cosmetic("news.com,~m.news.com,Blog.org##div[id^=\"ad-\"]"), .specific("div[id^=\"ad-\"]", ["news.com", "blog.org"]))
        XCTAssertEqual(FilterList.cosmetic("site.com#@#.ad-banner"), .exception(".ad-banner"))
        for line in ["##.x:-abp-has(.y)", "site.com##.x:has-text(Ad)", "##+js(nobab)", "##.x[", "##div{display:none}", "~site.com##.x", "##.x:xpath(//div)", "##a\\:b"] {
            XCTAssertNil(FilterList.cosmetic(line), line)
        }
    }

    func testConvertOrdersExceptionsLastAndDropsLiftedSelectors() throws {
        let rules = FilterList.convert(["! comment\n[Adblock Plus 2.0]\n@@||ok.com^\n||ads.com^\n##.ad\n##.promo\nx.com#@#.promo\nnews.com##.sponsor\nsite.com#$#abort-on-property-read x\n"])
        let network = try XCTUnwrap(JSONSerialization.jsonObject(with: Data(rules.network.utf8)) as? [[String: Any]])
        XCTAssertEqual(network.compactMap { ($0["action"] as? [String: String])?["type"] }, ["block", "ignore-previous-rules"])
        let cosmetic = try XCTUnwrap(JSONSerialization.jsonObject(with: Data(rules.cosmetic.utf8)) as? [[String: Any]])
        let selectors = cosmetic.compactMap { ($0["action"] as? [String: String])?["selector"] }
        XCTAssertEqual(selectors, [".ad", ".sponsor"])
    }

    /// WebKit itself must accept what the converter writes; one bad rule fails a whole list.
    @MainActor
    func testWebKitCompilesTheOutput() async throws {
        let sample = """
        ||doubleclick.net^
        ||ads.example.com^$script,image,third-party
        /adframe.$subdocument
        |https://track.
        @@||example.com/ads.js$script,domain=example.com
        ##.ad-banner
        ##div[id^="google_ads_"]
        ##a[href*="/ad/"] > img
        news.com##.sponsored:not(.x)
        """
        try await compile(FilterList.convert([sample]))
    }

    /// The real lists, when downloaded to a folder: CAIRN_FILTER_LISTS=/path swift test.
    @MainActor
    func testWebKitCompilesRealLists() async throws {
        guard let dir = ProcessInfo.processInfo.environment["CAIRN_FILTER_LISTS"] else { throw XCTSkip("set CAIRN_FILTER_LISTS to a folder of .txt lists") }
        let files = try FileManager.default.contentsOfDirectory(atPath: dir).filter { $0.hasSuffix(".txt") }
        let lists = try files.map { try String(contentsOfFile: "\(dir)/\($0)", encoding: .utf8) }
        let started = Date()
        let rules = FilterList.convert(lists)
        print("converted \(files) in \(Date().timeIntervalSince(started))s: \(rules.networkCount) network, \(rules.cosmeticCount) hiding rules, \(rules.network.utf8.count + rules.cosmetic.utf8.count) bytes")
        try await compile(rules)
    }

    @MainActor
    private func compile(_ rules: ContentRules) async throws {
        let store = try XCTUnwrap(WKContentRuleListStore.default())
        for (id, json) in [("test-network", rules.network), ("test-cosmetic", rules.cosmetic)] {
            let started = Date()
            let list = try await store.compileContentRuleList(forIdentifier: id, encodedContentRuleList: json)
            XCTAssertNotNil(list, id)
            print("compiled \(id) in \(Date().timeIntervalSince(started))s")
            try await store.removeContentRuleList(forIdentifier: id)
        }
    }
}
